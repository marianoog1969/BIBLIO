// comandos_url.rs — comando `open_url` con lista blanca de enlaces (botón Donar).

const ENLACES_PERMITIDOS: &[&str] = &["https://www.paypal.me/marianoog"];

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    if !ENLACES_PERMITIDOS.contains(&url.as_str()) {
        return Err(format!("Enlace no permitido: {url}"));
    }
    crate::exportar::abrir(&url)
}
