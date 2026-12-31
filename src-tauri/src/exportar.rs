// exportar.rs — Excel y CSV, y guardado en Descargas (con autonumérico) y apertura del fichero.

use rust_xlsxwriter::{Format, FormatBorder, Workbook};
use std::path::PathBuf;

/// Primer nombre libre en Descargas: «nombre.ext», «nombre (1).ext»…
pub fn ruta_descargas(nombre: &str, ext: &str) -> Result<PathBuf, String> {
    let carpeta = dirs::download_dir().or_else(|| dirs::home_dir().map(|h| h.join("Downloads"))).ok_or("No se encuentra la carpeta Descargas.")?;
    std::fs::create_dir_all(&carpeta).map_err(|e| e.to_string())?;
    let mut ruta = carpeta.join(format!("{nombre}.{ext}"));
    let mut n = 1;
    while ruta.exists() {
        ruta = carpeta.join(format!("{nombre} ({n}).{ext}"));
        n += 1;
    }
    Ok(ruta)
}

pub fn guardar(nombre: &str, ext: &str, bytes: &[u8]) -> Result<PathBuf, String> {
    let ruta = ruta_descargas(nombre, ext)?;
    std::fs::write(&ruta, bytes).map_err(|e| format!("No se pudo guardar el fichero: {e}"))?;
    Ok(ruta)
}

/// Abre un fichero o enlace con el programa por defecto.
pub fn abrir(destino: &str) -> Result<(), String> {
    #[cfg(windows)]
    let r = {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("cmd").args(["/C", "start", "", destino]).creation_flags(0x08000000).spawn()
    };
    #[cfg(not(windows))]
    let r = std::process::Command::new("xdg-open").arg(destino).spawn();
    r.map(|_| ()).map_err(|e| format!("No se pudo abrir: {e}"))
}

pub fn excel(cabeceras: &[&str], filas: &[Vec<String>]) -> Result<Vec<u8>, String> {
    let mut wb = Workbook::new();
    let hoja = wb.add_worksheet();
    let cab = Format::new().set_bold().set_border(FormatBorder::Thin).set_background_color("#E9ECF1");
    for (c, t) in cabeceras.iter().enumerate() { hoja.write_with_format(0, c as u16, *t, &cab).map_err(|e| e.to_string())?; }
    for (r, fila) in filas.iter().enumerate() {
        for (c, celda) in fila.iter().enumerate() { hoja.write(r as u32 + 1, c as u16, celda).map_err(|e| e.to_string())?; }
    }
    hoja.set_freeze_panes(1, 0).map_err(|e| e.to_string())?;
    hoja.autofit();
    wb.save_to_buffer().map_err(|e| e.to_string())
}

/// CSV con «;» y BOM, para que Excel lo abra bien.
pub fn csv(cabeceras: &[&str], filas: &[Vec<String>]) -> Vec<u8> {
    let celda = |s: &str| {
        // Un texto que empieza por = + - @ se ejecutaría como fórmula al abrirlo.
        let s = if s.starts_with(['=', '+', '-', '@']) { format!("'{s}") } else { s.to_string() };
        if s.contains([';', '"', '\n', '\r']) { format!("\"{}\"", s.replace('"', "\"\"")) } else { s }
    };
    let mut out = String::from("\u{FEFF}");
    out.push_str(&cabeceras.iter().map(|s| celda(s)).collect::<Vec<_>>().join(";"));
    for f in filas { out.push_str("\r\n"); out.push_str(&f.iter().map(|s| celda(s)).collect::<Vec<_>>().join(";")); }
    out.push_str("\r\n");
    out.into_bytes()
}
