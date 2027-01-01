// Manual.tsx — manual de ayuda embebido (Tailwind). Se actualiza en cada versión.

import { useState } from "react";

interface Seccion {
  id: string;
  titulo: string;
  contenido: React.ReactNode;
}

const SECCIONES: Seccion[] = [
  { id: "introduccion", titulo: "Introducción", contenido: <>
    <p>Biblioteca lleva el catálogo de libros, las fichas de los lectores y los préstamos. Funciona en un solo ordenador y guarda todo en el fichero <b>biblioteca.db</b>, junto al programa.</p>
    <p>Solo necesita internet para los libros que no estén en el catálogo cargado en el ordenador. Lo demás funciona sin conexión.</p></> },
  { id: "mostrador", titulo: "Mostrador", contenido: <>
    <p>Es la pantalla para atender. Tiene un solo campo, siempre listo para leer:</p>
    <ul>
      <li><b>Prestar:</b> lee el carné del lector, o escribe su nombre, y después los libros uno tras otro. Pulsa <b>Terminar</b> o lee el carné de la siguiente persona.</li>
      <li><b>Devolver:</b> sin ningún lector elegido, lee el libro. La aplicación dice dónde colocarlo.</li>
    </ul>
    <p>Con un lector elegido se ve lo que ya tenía, para renovarlo o devolverlo con un botón.</p>
    <p>Si lees el ISBN y hay varios ejemplares iguales libres, la aplicación pregunta cuál se lleva. Si varios lectores tienen el mismo título, pregunta quién lo devuelve.</p>
    <p>A la derecha están los préstamos <b>vencidos</b> y los que <b>vencen en los próximos 7 días</b>. Pulsa uno para atender a ese lector.</p></> },
  { id: "acceso", titulo: "Acceso y permisos", contenido: <>
    <p>La primera vez, la aplicación pide crear el usuario principal, el <b>superadmin</b>, que puede hacer todo. Guarda bien esa contraseña: no se puede recuperar.</p>
    <p>Los demás usuarios se crean en <b>Ajustes</b>, <b>Usuarios</b>, con una contraseña provisional que cambiarán al entrar. Tras cinco intentos fallidos hay que esperar un minuto.</p>
    <ul><li><b>Administrador:</b> todo, salvo cambiar los permisos de los roles.</li><li><b>Gestión:</b> libros, lectores, préstamos e informes.</li><li><b>Consulta:</b> solo ver libros.</li></ul>
    <p>En <b>Ajustes</b>, <b>Roles y permisos</b>, se ajusta lo que puede hacer cada rol o se crean otros.</p></> },
  { id: "lector", titulo: "Lector de códigos", contenido: <>
    <p>Sirve cualquier lector USB o Bluetooth que funcione como un teclado y envíe <b>Intro</b> al final, que es lo habitual. No hay que instalar nada.</p>
    <ul>
      <li><b>En un campo de código:</b> el código entra en ese campo.</li>
      <li><b>En el Mostrador:</b> si lees un carné, elige a ese lector. Si lees un libro, lo presta al lector elegido o, si no hay ninguno, lo devuelve.</li>
      <li><b>En las demás pantallas, con el cursor fuera de los campos:</b> abre la ficha del lector o del libro. Si el libro no está, empieza el alta.</li>
    </ul>
    <p>El QR de los carnés solo lo leen los lectores 2D. El código de barras lo leen todos.</p>
    <p>Si al leer no pasa nada, abre el Bloc de notas y lee un libro. Deben aparecer 13 cifras y un salto de línea. Si falta el salto, actívalo con el manual del lector (suele llamarse «sufijo Enter» o «CR»).</p></> },
  { id: "libros", titulo: "Libros", contenido: <>
    <p><b>Añadir libro:</b> lee el código de barras. Los datos salen del catálogo cargado en el ordenador. Si el libro no está, se buscan por internet en la Biblioteca Nacional de España y en Open Library. Revísalos y guarda. Si el libro no lleva ISBN, busca por título y autor o rellena los datos a mano.</p>
    <p><b>Alta en serie:</b> para muchos libros. Lee un código tras otro sin esperar; cada libro se guarda solo.</p>
    <p><b>Ejemplares:</b> cada copia física tiene su código, como E000001. Si tienes varias copias, añádelas en la ficha del libro. Ahí también se marcan como extraviadas o de baja.</p>
    <p><b>Libros iguales:</b> comparten ISBN, así que se distinguen por su etiqueta. En <b>Etiquetas</b> se crea un PDF con el título y el código de cada ejemplar. Para sacar una sola pegatina, abre la ficha del libro y pulsa <b>Etiqueta</b> en ese ejemplar; en hoja A4 puedes elegir el hueco libre y aprovechar la misma hoja. Pega la etiqueta que corresponda en cada copia y léela al prestar y al devolver.</p>
    <p>Un libro que se ha prestado alguna vez no se puede eliminar, para no perder el historial: da de baja sus ejemplares.</p></> },
  { id: "ubicacion", titulo: "Ubicación", contenido: <>
    <p>Cada ejemplar tiene su <b>sala</b>, su <b>estante</b> y su <b>balda</b>.</p>
    <p>Primero se crean en <b>Ajustes</b>, <b>Ubicaciones</b>. Escribe la sala, los estantes y las baldas de cada estante: con «1-6» y «1-5» se crean seis estantes de cinco baldas. Ahí también se cambian de nombre o se eliminan, si no tienen libros.</p>
    <p>Después se eligen de una lista:</p>
    <ul>
      <li><b>Al dar de alta:</b> elige la ubicación una vez. La aplicación la recuerda para los libros siguientes, también en el alta en serie.</li>
      <li><b>Libros ya dados de alta:</b> pulsa <b>Colocar</b>, elige una balda y lee los libros que hay en ella.</li>
      <li><b>Un solo ejemplar:</b> cámbialo en la ficha del libro, con el botón <b>Ubicación</b>.</li>
    </ul>
    <p>En Libros puedes filtrar por ubicación y ver solo los disponibles o los prestados. Al devolver un libro, el aviso dice dónde colocarlo. En Informes, el <b>inventario por ubicación</b> sirve para repasar las estanterías.</p></> },
  { id: "lectores", titulo: "Lectores", contenido: <>
    <p>Solo el nombre es obligatorio. El número de lector se asigna solo si lo dejas vacío. Si escribes un DNI o NIE, se comprueba la letra.</p>
    <p><b>Carnés:</b> el botón crea un PDF con los que faltan por imprimir. También se puede sacar uno suelto desde la ficha del lector. Si cambias el número de un lector, imprime su carné otra vez.</p>
    <p>Un lector inactivo conserva su historial, pero no puede llevarse libros.</p></> },
  { id: "prestamos", titulo: "Préstamos", contenido: <>
    <p>Aquí está el listado completo: en curso, vencidos e historial. Para atender a un lector, usa el <b>Mostrador</b>.</p>
    <p><b>Renovar:</b> el plazo vuelve a contar desde hoy.</p>
    <p>Los días de préstamo, los libros por lector y las renovaciones se fijan en <b>Ajustes</b>, <b>Configuración</b>. De entrada son 21 días, 3 libros y 2 renovaciones.</p></> },
  { id: "informes", titulo: "Informes", contenido: <p>Cada listado sale en PDF con el membrete oficial, en Excel o en CSV. Se guarda en Descargas y se abre solo.</p> },
  { id: "impresion", titulo: "Etiquetas y carnés en papel", contenido: <>
    <p>Al imprimir etiquetas o carnés se elige el papel. La aplicación recuerda el último:</p>
    <ul>
      <li><b>Hoja A4:</b> 24 etiquetas adhesivas de 70 × 37 mm, o diez carnés en tamaño tarjeta con líneas de corte.</li>
      <li><b>Rollo de etiquetas:</b> una por página, para impresoras de etiquetas. Escribe el ancho y el alto de la etiqueta. Las de libro miden 40 × 20 mm como mínimo, y los carnés, 70 × 40 mm. Con un rollo estrecho, como el de 62 mm, pon 62 de ancho y 90 de alto: el carné sale girado.</li>
    </ul>
    <p>La medida debe ser la misma en la aplicación, en la impresora y al imprimir el PDF, siempre a tamaño real. Un carné en papel adhesivo se pega sobre una tarjeta o una cartulina.</p></> },
  { id: "catalogo", titulo: "Catálogo sin internet", contenido: <>
    <p>La Biblioteca Nacional de España publica su catálogo de libros modernos. Si lo cargas, al leer un ISBN los datos salen sin conexión.</p>
    <ul>
      <li>En <b>Ajustes</b>, <b>Configuración</b>, pulsa <b>Descargar de la BNE</b>. Se abre el navegador y guarda el archivo <b>monomodernas-MARC.mrc</b>. Es grande y puede tardar.</li>
      <li>Pulsa <b>Elegir archivo</b> y selecciónalo. Mientras se carga puedes seguir trabajando.</li>
      <li>Al terminar puedes borrar el archivo descargado.</li>
    </ul>
    <p>Queda en <b>catalogo.db</b>, junto al programa. No entra en las copias de seguridad, porque se puede volver a cargar. Para actualizarlo, repite los pasos: el nuevo sustituye al anterior.</p>
    <p>La búsqueda por título y autor sigue necesitando internet.</p>
    <p>Fuente: Biblioteca Nacional de España, licencia CC BY 4.0.</p></> },
  { id: "copias", titulo: "Copias de seguridad", contenido: <>
    <p>En <b>Ajustes</b>, <b>Configuración</b>, «Hacer copia ahora» guarda una copia completa en Descargas. Llévala después a otro sitio, como un USB o una carpeta de red.</p>
    <p>Para restaurarla, cierra la aplicación y pon la copia en el lugar de <b>biblioteca.db</b>, con ese mismo nombre.</p></> },
  { id: "accesibilidad", titulo: "Letra, tema y sesión", contenido: <><p>El tamaño de letra se cambia desde tu nombre o con <b>Ctrl +</b>, <b>Ctrl −</b> y <b>Ctrl 0</b>. El tema claro u oscuro se elige también al pulsar <b>tu nombre</b>, abajo a la izquierda. Ahí se cambia además la contraseña y se cierra la sesión.</p></> },
];

export default function Manual() {
  const [activa, setActiva] = useState(SECCIONES[0].id);
  const seccion = SECCIONES.find((s) => s.id === activa)!;

  return (
    <div className="flex gap-10 h-full">
      <nav className="w-56 shrink-0 overflow-y-auto p-0.5">
        {SECCIONES.map((s) => (
          <button key={s.id} onClick={() => setActiva(s.id)}
            className={`block w-full text-left px-3 py-2 rounded-lg text-sm ${
              s.id === activa ? "bg-marca-50 text-marca-700 font-semibold" : "text-gray-600 hover:bg-gray-100"}`}>
            {s.titulo}
          </button>
        ))}
      </nav>
      <article className="flex-1 overflow-y-auto pr-2 max-w-2xl text-[0.9375rem] leading-relaxed space-y-3 [&_ul]:list-disc [&_ul]:pl-5 [&_ul]:space-y-1.5">
        <h2 className="text-2xl font-semibold">{seccion.titulo}</h2>
        {seccion.contenido}
      </article>
    </div>
  );
}
