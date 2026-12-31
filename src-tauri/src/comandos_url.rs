// comandos_url.rs — comando `open_url` con lista blanca de enlaces (Donar y catálogo de la BNE).

const ENLACES_PERMITIDOS: &[&str] = &[
    "https://www.paypal.me/marianoog",
    "https://www.bne.es/media/datosgob/catalogo-bibliografico/monografias-modernas/monomodernas-MARC.mrc",
];

#[tauri::command]
pub fn open_url(url: String) -> Result<(), String> {
    if !ENLACES_PERMITIDOS.contains(&url.as_str()) {
        return Err(format!("Enlace no permitido: {url}"));
    }
    crate::exportar::abrir(&url)
}
