fn main() {
    // Número de compilación (AAAAMMDD.HHMM) que se muestra en el login y en «Acerca de».
    println!("cargo:rustc-env=BUILD_NUMBER={}", fecha_compilacion());
    tauri_build::build()
}

fn fecha_compilacion() -> String {
    use std::time::{SystemTime, UNIX_EPOCH};
    let s = SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0) as i64;
    let (dias, resto) = (s / 86400, s % 86400);
    // Algoritmo civil_from_days (Howard Hinnant).
    let z = dias + 719468;
    let era = z / 146097;
    let doe = z - era * 146097;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let a = yoe + era * 400 + if m <= 2 { 1 } else { 0 };
    format!("{a:04}{m:02}{d:02}.{:02}{:02}", resto / 3600, resto % 3600 / 60)
}
