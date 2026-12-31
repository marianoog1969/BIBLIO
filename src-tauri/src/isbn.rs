// isbn.rs — limpieza y validación de lo que envía el lector de códigos de barras.

/// Normaliza un ISBN-10 o ISBN-13 (con guiones, espacios o el suplemento de 5 cifras
/// que algunos lectores añaden) a ISBN-13 sin guiones.
pub fn normalizar(entrada: &str) -> Result<String, String> {
    let s: String = entrada.chars().filter(|c| c.is_ascii_alphanumeric()).collect::<String>().to_uppercase();
    let s = s.strip_prefix("ISBN").unwrap_or(&s).to_string();
    let digitos = |t: &str| t.bytes().all(|b| b.is_ascii_digit());

    if s.len() == 10 && digitos(&s[..9]) && (digitos(&s[9..]) || s.ends_with('X')) {
        let suma: u32 = s.bytes().enumerate()
            .map(|(i, b)| (10 - i as u32) * if b == b'X' { 10 } else { (b - b'0') as u32 }).sum();
        if suma % 11 != 0 {
            return Err(format!("El ISBN {s} no es correcto: no cuadra el dígito de control."));
        }
        let base = format!("978{}", &s[..9]);
        return Ok(format!("{base}{}", control13(&base)));
    }
    // 13 cifras, o 15/18 si el lector también ha leído el código suplementario (2 o 5 cifras).
    if matches!(s.len(), 13 | 15 | 18) && digitos(&s) {
        let s = &s[..13];
        if !s.starts_with("978") && !s.starts_with("979") {
            return Err(format!("El código {s} no es un ISBN (debe empezar por 978 o 979)."));
        }
        if control13(&s[..12]).to_string() != s[12..] {
            return Err(format!("El ISBN {s} no es correcto: no cuadra el dígito de control."));
        }
        return Ok(s.to_string());
    }
    Err("El código leído no es un ISBN de 10 o 13 cifras.".into())
}

fn control13(doce: &str) -> u32 {
    let suma: u32 = doce.bytes().enumerate()
        .map(|(i, b)| (b - b'0') as u32 * if i % 2 == 0 { 1 } else { 3 }).sum();
    (10 - suma % 10) % 10
}

/// ISBN de un campo 020 de MARC, que puede llevar detrás una aclaración: «978-84-376-0494-7 (rúst.)».
pub fn de_marc(s: &str) -> Option<String> {
    normalizar(s.split('(').next().unwrap_or("")).ok()
}

#[cfg(test)]
mod tests {
    use super::normalizar;
    #[test]
    fn formatos_validos() {
        for e in ["9788437604947", "978-84-376-0494-7", "84-376-0494-X", "843760494x", "ISBN 9788437604947", "978843760494751299"] {
            assert_eq!(normalizar(e).unwrap(), "9788437604947", "{e}");
        }
    }
    #[test]
    fn rechaza_errores() {
        for e in ["", "9788437604948", "8437604940", "8410076472519", "E000001", "ñandú12345678", "97884376049"] {
            assert!(normalizar(e).is_err(), "{e}");
        }
    }
}
