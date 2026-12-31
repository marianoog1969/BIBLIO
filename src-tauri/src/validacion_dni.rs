// validacion_dni.rs — validación de DNI y NIE (letra de control, mod 23).
// Comando Tauri `validar_documento` y función pura reutilizable.

const LETRAS: &[u8] = b"TRWAGMYFPDXBNJZSQVHLCKE";

/// Valida un DNI (8 dígitos + letra) o NIE (X/Y/Z + 7 dígitos + letra).
pub fn validar(doc: &str) -> bool {
    let doc = doc.trim().to_uppercase();
    if doc.len() != 9 || !doc.is_ascii() { return false; }
    let (cuerpo, letra) = doc.split_at(8);
    let letra = letra.as_bytes()[0];

    // NIE: primera letra X/Y/Z -> 0/1/2
    let numero: String = match cuerpo.chars().next() {
        Some('X') => format!("0{}", &cuerpo[1..]),
        Some('Y') => format!("1{}", &cuerpo[1..]),
        Some('Z') => format!("2{}", &cuerpo[1..]),
        _ => cuerpo.to_string(),
    };
    match numero.parse::<u32>() {
        Ok(n) => LETRAS[(n % 23) as usize] == letra,
        Err(_) => false,
    }
}

/// Tiene forma de DNI o NIE (y por tanto hay que exigirle la letra correcta).
pub fn parece_dni(doc: &str) -> bool {
    let d = doc.as_bytes();
    d.len() == 9 && d[1..8].iter().all(u8::is_ascii_digit) && (d[0].is_ascii_digit() || b"XYZ".contains(&d[0])) && d[8].is_ascii_alphabetic()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn dni_ok() { assert!(validar("12345678Z")); }
    #[test]
    fn nie_ok() { assert!(validar("X1234567L")); }
    #[test]
    fn dni_mal() { assert!(!validar("12345678A")); }
}
