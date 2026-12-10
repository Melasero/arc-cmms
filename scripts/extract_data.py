"""
ARC CMMS — Extractor de datos desde SISTEMA_CONTROL_NUEVO.xlsm
Calcula DM, MTBF, MTTR usando interval-merging (misma metodología que Dashboard_Ejecutivo_Mantenimiento_v6.py)
Genera JSON en public/data/ para el frontend React.

Uso: python scripts/extract_data.py
"""

import sys
import json
import warnings
from pathlib import Path
from datetime import datetime, timedelta, timezone

import numpy as np
import pandas as pd

warnings.filterwarnings("ignore")

# ── Rutas ──────────────────────────────────────────────────────────────────────
EXCEL_PATH = Path(r"C:\Users\Vince\Dropbox\PROYECTO ARC ANDACHAHUA\SISTEMA_CONTROL_NUEVO.xlsm")
OUT_DIR = Path(__file__).parent.parent / "public" / "data"
OUT_DIR.mkdir(parents=True, exist_ok=True)

SHEET_INT   = "Registro de Intervenciones"
SHEET_PM    = "PLAN MANTENIMIENTO"

DM_META_DEFAULT = 0.88

LINEA = {
    "VOLQUETE": "blanca", "TRACTOR": "amarilla", "MOTONIVELADORA": "amarilla",
    "RETROEXCAVADORA": "amarilla", "MINI CARGADOR": "amarilla",
    "CAMION CISTERNA": "blanca", "CAMIONETA": "blanca",
}


# ── Helpers ────────────────────────────────────────────────────────────────────

def _safe(val):
    """Convierte NaN/NaT/Timestamp a tipos JSON-serializables."""
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return None
    if isinstance(val, (pd.Timestamp, datetime)):
        return val.isoformat()
    if isinstance(val, (np.integer,)):
        return int(val)
    if isinstance(val, (np.floating,)):
        return float(val)
    return val


def _fusionar_intervalos(intervalos: list, v_ini: pd.Timestamp, v_fin: pd.Timestamp) -> float:
    """
    Recorta y fusiona intervalos (ini, fin) dentro de la ventana [v_ini, v_fin].
    Devuelve horas totales inoperativas sin duplicar solapamientos.
    Idéntico al algoritmo de Dashboard_Ejecutivo_Mantenimiento_v6.py.
    """
    clipeados = []
    for ini, fin in intervalos:
        ini_c = max(ini, v_ini)
        fin_c = min(fin, v_fin)
        if fin_c > ini_c:
            clipeados.append((ini_c, fin_c))

    if not clipeados:
        return 0.0

    clipeados.sort(key=lambda x: x[0])
    fusionados = [list(clipeados[0])]
    for ini, fin in clipeados[1:]:
        if ini <= fusionados[-1][1]:
            fusionados[-1][1] = max(fusionados[-1][1], fin)
        else:
            fusionados.append([ini, fin])

    return sum((f - i).total_seconds() / 3600 for i, f in fusionados)


# ── Carga de intervenciones ────────────────────────────────────────────────────

def cargar_intervenciones() -> pd.DataFrame:
    df = pd.read_excel(EXCEL_PATH, sheet_name=SHEET_INT, header=1)
    df.columns = [str(c).strip() for c in df.columns]

    # Normalizar nombre columna equipo
    if "EQUIPO" not in df.columns and "EQUIPOS" in df.columns:
        df = df.rename(columns={"EQUIPOS": "EQUIPO"})

    df = df.dropna(subset=["EQUIPO"]).copy()
    df["EQUIPO"] = df["EQUIPO"].astype(str).str.strip().str.upper()

    # Fechas
    for col in ["FECHA", "H. INICIO INTERV.", "H. FIN INTERV."]:
        if col in df.columns:
            df[col] = pd.to_datetime(df[col], dayfirst=True, errors="coerce")

    # H. PARADA como inicio real si existe
    if "H. PARADA" in df.columns:
        df["H. PARADA"] = pd.to_datetime(df["H. PARADA"], dayfirst=True, errors="coerce")
        df["H_INICIO_REAL"] = df["H. PARADA"].fillna(df.get("H. INICIO INTERV."))
    else:
        df["H_INICIO_REAL"] = df.get("H. INICIO INTERV.")

    # Duración neta
    if "H. FIN INTERV." in df.columns and "H_INICIO_REAL" in df.columns:
        dur = (df["H. FIN INTERV."] - df["H_INICIO_REAL"]).dt.total_seconds() / 3600
        if "H_NETAS_REPARACION" in df.columns:
            df["Horas_Rep"] = pd.to_numeric(df["H_NETAS_REPARACION"], errors="coerce").fillna(dur)
        else:
            df["Horas_Rep"] = dur
    else:
        df["Horas_Rep"] = 0.0
    df["Horas_Rep"] = df["Horas_Rep"].fillna(0).clip(lower=0)

    # Tipo de intervención normalizado
    for c in ["TIPO DE INTERVENCION", "SISTEMA", "CONDICIÓN", "APLICA KPI"]:
        if c in df.columns:
            df[c] = df[c].astype(str).str.strip().str.upper().replace({"NAN": np.nan, "": np.nan})

    # Usar APLICA KPI como proxy de APLICA DM (SI = cuenta para DM)
    if "APLICA KPI" in df.columns:
        df["APLICA_DM"] = df["APLICA KPI"].fillna("SI") == "SI"
    else:
        df["APLICA_DM"] = True

    return df


# ── Cálculo de KPIs por equipo ─────────────────────────────────────────────────

def calcular_kpis(df: pd.DataFrame, v_ini: pd.Timestamp, v_fin: pd.Timestamp) -> list:
    """
    %DM = (HorasPeriodo - HorasInop) / HorasPeriodo × 100   (interval merging)
    MTBF = HorasOperativas / Fallas
    MTTR = HorasInop / Fallas
    Solo intervenciones CORRECTIVO con H_FIN presente cuentan para DM.
    """
    horas_periodo = (v_fin - v_ini).total_seconds() / 3600
    df_v = df[(df["FECHA"] >= v_ini) & (df["FECHA"] <= v_fin)].copy()

    resultados = []
    for equipo, grp in df_v.groupby("EQUIPO"):
        # Intervalos que aplican a DM (correctivos cerrados)
        dm_grp = grp[
            grp["APLICA_DM"] &
            grp["H_INICIO_REAL"].notna() &
            grp["H. FIN INTERV."].notna()
        ]
        intervalos = list(zip(dm_grp["H_INICIO_REAL"], dm_grp["H. FIN INTERV."]))
        horas_inop = _fusionar_intervalos(intervalos, v_ini, v_fin)
        horas_op   = max(0, horas_periodo - horas_inop)
        dm_pct     = max(0.0, min(100.0, horas_op / horas_periodo * 100)) if horas_periodo > 0 else 0.0

        # Fallas = correctivos APLICA_DM con fin registrado
        fallas = len(dm_grp[
            dm_grp["TIPO DE INTERVENCION"].str.contains("CORRECTIVO", na=False)
        ])
        mtbf = round(horas_op / fallas, 2) if fallas > 0 else round(horas_op, 2)
        mttr = round(horas_inop / fallas, 2) if fallas > 0 else 0.0

        # Totales por tipo
        tipos = grp["TIPO DE INTERVENCION"].value_counts().to_dict()
        total_preventivo = int(tipos.get("PREVENTIVO", 0))
        total_correctivo = int(tipos.get("CORRECTIVO", 0))
        total_pendiente  = int(tipos.get("PENDIENTE", 0))

        # Estado: fuera_servicio si tiene intervención abierta (sin fin) correctiva
        tiene_abierta = not grp[
            grp["TIPO DE INTERVENCION"].str.contains("CORRECTIVO|PENDIENTE", na=False) &
            grp["H. FIN INTERV."].isna()
        ].empty

        resultados.append({
            "equipo": equipo,
            "dm_pct": round(dm_pct, 2),
            "dm_meta": DM_META_DEFAULT * 100,
            "cumple_meta": dm_pct >= (DM_META_DEFAULT * 100),
            "brecha_pp": round(dm_pct - DM_META_DEFAULT * 100, 2),
            "horas_inop": round(horas_inop, 2),
            "horas_op": round(horas_op, 2),
            "mtbf": mtbf,
            "mttr": mttr,
            "fallas": fallas,
            "total_preventivo": total_preventivo,
            "total_correctivo": total_correctivo,
            "total_pendiente": total_pendiente,
            "estado": "fuera_servicio" if tiene_abierta else "operativo",
        })

    return sorted(resultados, key=lambda x: x["dm_pct"])


# ── KPIs globales de flota ─────────────────────────────────────────────────────

def kpis_globales(equipos: list, horas_periodo: float) -> dict:
    total_fallas = sum(e["fallas"] for e in equipos)
    total_inop   = sum(e["horas_inop"] for e in equipos)
    total_op     = sum(e["horas_op"] for e in equipos)
    n = len(equipos)

    dm_global    = total_op / (total_op + total_inop) * 100 if (total_op + total_inop) > 0 else 0
    mtbf_global  = total_op / total_fallas if total_fallas > 0 else total_op
    mttr_global  = total_inop / total_fallas if total_fallas > 0 else 0
    backlog      = sum(e["total_pendiente"] for e in equipos)
    fuera_srv    = sum(1 for e in equipos if e["estado"] == "fuera_servicio")
    operativos   = n - fuera_srv
    disponibilidad_flota = operativos / n * 100 if n > 0 else 0

    return {
        "dm_global": round(dm_global, 2),
        "dm_meta": DM_META_DEFAULT * 100,
        "mtbf_global": round(mtbf_global, 2),
        "mttr_global": round(mttr_global, 2),
        "total_fallas": total_fallas,
        "total_equipos": n,
        "operativos": operativos,
        "fuera_servicio": fuera_srv,
        "backlog": backlog,
        "disponibilidad_flota": round(disponibilidad_flota, 2),
    }


# ── Intervenciones recientes ───────────────────────────────────────────────────

def intervenciones_recientes(df: pd.DataFrame, n: int = 50) -> list:
    cols_base = ["EQUIPO", "FECHA", "TIPO DE INTERVENCION", "SISTEMA",
                 "SÍNTOMA", "TRABAJO REALIZADO", "TÉCNICO", "Horas_Rep",
                 "H_INICIO_REAL", "H. FIN INTERV.", "OT", "CONDICIÓN"]
    cols = [c for c in cols_base if c in df.columns]
    recientes = (
        df.sort_values("FECHA", ascending=False)
        .head(n)[cols]
        .copy()
    )
    rows = []
    for _, r in recientes.iterrows():
        rows.append({k: _safe(v) for k, v in r.items()})
    return rows


# ── DM por semana (tendencia) ──────────────────────────────────────────────────

def dm_por_semana(df: pd.DataFrame) -> list:
    """DM global semanal para el gráfico de tendencia."""
    df = df.copy()
    df["SEMANA_ISO"] = df["FECHA"].dt.isocalendar().week.astype(int)
    df["AÑO"] = df["FECHA"].dt.year.astype(int)

    resultados = []
    for (anio, sem), grp in df.groupby(["AÑO", "SEMANA_ISO"]):
        # Ventana de la semana
        primer_dia = grp["FECHA"].min().replace(hour=0, minute=0, second=0)
        ultimo_dia = grp["FECHA"].max().replace(hour=23, minute=59, second=59)
        h_periodo  = max(1, (ultimo_dia - primer_dia).total_seconds() / 3600)
        total_inop = grp["Horas_Rep"].sum()
        dm = max(0, min(100, (h_periodo - total_inop) / h_periodo * 100))

        resultados.append({
            "semana": f"S{sem}",
            "año": int(anio),
            "dm_pct": round(dm, 1),
            "preventivo": int((grp["TIPO DE INTERVENCION"] == "PREVENTIVO").sum()),
            "correctivo": int((grp["TIPO DE INTERVENCION"] == "CORRECTIVO").sum()),
            "pendiente": int((grp["TIPO DE INTERVENCION"] == "PENDIENTE").sum()),
        })
    return sorted(resultados, key=lambda x: (x["año"], int(x["semana"][1:])))


# ── Backlog ────────────────────────────────────────────────────────────────────

def backlog_items(df: pd.DataFrame) -> list:
    pendientes = df[
        df["TIPO DE INTERVENCION"].str.contains("PENDIENTE|CORRECTIVO", na=False) &
        df["H. FIN INTERV."].isna()
    ].copy()
    rows = []
    for _, r in pendientes.sort_values("FECHA").iterrows():
        rows.append({
            "equipo": str(r.get("EQUIPO", "")),
            "fecha": _safe(r.get("FECHA")),
            "sintoma": str(r.get("SÍNTOMA", "") or ""),
            "sistema": str(r.get("SISTEMA", "") or ""),
            "tipo": str(r.get("TIPO DE INTERVENCION", "") or ""),
            "tecnico": str(r.get("TÉCNICO", "") or ""),
        })
    return rows


# ── Main ───────────────────────────────────────────────────────────────────────

def main():
    print("⚙  Leyendo Excel...")
    df = cargar_intervenciones()
    print(f"   {len(df)} registros | {df['EQUIPO'].nunique()} equipos")

    # Ventana: último mes completo hasta hoy
    hoy = pd.Timestamp.now().normalize()
    v_ini = (hoy - pd.DateOffset(months=1)).replace(day=1)
    v_fin = hoy

    print(f"   Período KPIs: {v_ini.date()} → {v_fin.date()}")

    equipos_kpis = calcular_kpis(df, v_ini, v_fin)
    globales = kpis_globales(equipos_kpis, (v_fin - v_ini).total_seconds() / 3600)

    # ── Escritura de archivos JSON ──────────────────────────────────────────────
    archivos = {
        "kpis_globales.json":   globales,
        "equipos_kpis.json":    equipos_kpis,
        "intervenciones.json":  intervenciones_recientes(df, 100),
        "tendencia_dm.json":    dm_por_semana(df),
        "backlog.json":         backlog_items(df),
        "meta.json": {
            "generado": datetime.now().isoformat(),
            "total_registros": len(df),
            "v_ini": v_ini.isoformat(),
            "v_fin": v_fin.isoformat(),
            "excel_path": str(EXCEL_PATH),
        },
    }

    for nombre, datos in archivos.items():
        ruta = OUT_DIR / nombre
        with open(ruta, "w", encoding="utf-8") as f:
            json.dump(datos, f, ensure_ascii=False, indent=2, default=str)
        print(f"   ✓ {nombre}")

    print(f"\n✅ Listo → {OUT_DIR}")
    print(f"   DM Global: {globales['dm_global']:.1f}%  |  MTBF: {globales['mtbf_global']:.1f}h  |  MTTR: {globales['mttr_global']:.1f}h")
    print(f"   Equipos: {globales['total_equipos']}  |  Operativos: {globales['operativos']}  |  Backlog: {globales['backlog']}")


if __name__ == "__main__":
    main()
