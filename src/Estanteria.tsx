// Estanteria.tsx — la biblioteca dibujada: cada lomo es un ejemplar y cada hueco, uno prestado.
const MAX = 60; // lomos que caben con holgura en la pantalla

/** Cuántos ejemplares representa cada lomo. */
export const porLomo = (ejemplares: number) => Math.max(1, Math.ceil(ejemplares / MAX));

const COLORES = ["#4A90D9", "#F4F7FC", "#2F62B5", "#E8601C", "#8DB0FB", "#C9D8F0", "#3A6FE6", "#F4F7FC", "#5E7FB3"];
// Azar fijo: la misma posición da siempre el mismo lomo, para que la estantería no baile.
const azar = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

export function Estanteria({ ejemplares, prestados, className = "" }: { ejemplares: number; prestados: number; className?: string }) {
  const lomos = Math.min(MAX, Math.ceil(ejemplares / porLomo(ejemplares)));
  // Al menos un hueco si hay algo prestado, y al menos un lomo si queda algo en la sala.
  const huecos = prestados === 0 ? 0 : prestados >= ejemplares ? lomos : Math.min(lomos - 1, Math.max(1, Math.round((prestados / ejemplares) * lomos)));
  const fuera = new Set([...Array(lomos).keys()].sort((a, b) => azar(a, 9) - azar(b, 9)).slice(0, huecos));
  return (
    <div className={className} aria-hidden="true">
      <div className="flex items-end gap-[3px] h-36">
        {[...Array(lomos).keys()].map((i) => {
          // Salto fijo por la paleta, para que se repartan los colores y el naranja aparezca siempre.
          const color = COLORES[(i * 4 + 1 + (azar(i, 1) > 0.8 ? 1 : 0)) % COLORES.length];
          const claro = color === "#F4F7FC" || color === "#C9D8F0" || color === "#8DB0FB";
          const banda = claro ? "#2F62B5" : "#F4F7FC";
          const tipo = Math.floor(azar(i, 4) * 3);
          // El último se apoya en los demás, como cuando la balda no está llena.
          const apoyado = i === lomos - 1 && lomos > 2 && lomos < 45 && !fuera.has(i) && !fuera.has(i - 1);
          const caja = { flex: `0 1 ${1 + azar(i, 2) * 0.9}rem`, height: `${64 + azar(i, 3) * 34}%`, minWidth: 0 };
          return fuera.has(i)
            ? <span key={i} style={caja} className="rounded-t-[3px] border border-b-0 border-dashed border-white/35" />
            : <span key={i} style={{ ...caja, background: color, ...(apoyado ? { transform: "rotate(-11deg)", transformOrigin: "bottom right", marginLeft: "1.6rem" } : {}) }} className="relative rounded-t-[3px]">
                {tipo < 2 && <i className="absolute inset-x-0 top-[14%] h-[5%]" style={{ background: banda }} />}
                {tipo === 1 && <i className="absolute inset-x-0 bottom-[16%] h-[5%]" style={{ background: banda }} />}
              </span>;
        })}
      </div>
      <div className="h-1.5 rounded-full bg-white/90 -mx-3" />
    </div>
  );
}
