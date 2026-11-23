// =========================================================================
// GENERADOR PURO DE CÓDIGOS QR (ISO/IEC 18004) EN SVG — SIN DEPENDENCIAS
// Soporta modo Byte (UTF-8), Nivel de corrección L (Versiones 1 a 8)
// =========================================================================

// Capacidad de bytes de datos por versión en Nivel L (ECC Level L = 01)
// [totalCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataCwGroup1, numBlocksGroup2, dataCwGroup2]
const VERSION_TABLE_L = [
    null,
    [26, 7, 1, 19, 0, 0],   // V1 (21x21) -> hasta 17 bytes
    [44, 10, 1, 34, 0, 0],  // V2 (25x25) -> hasta 32 bytes
    [70, 15, 1, 55, 0, 0],  // V3 (29x29) -> hasta 53 bytes
    [100, 20, 1, 80, 0, 0], // V4 (33x33) -> hasta 78 bytes
    [134, 26, 1, 108, 0, 0],// V5 (37x37) -> hasta 106 bytes
    [172, 18, 2, 68, 0, 0], // V6 (41x41) -> hasta 134 bytes
    [196, 20, 2, 78, 0, 0], // V7 (45x45) -> hasta 154 bytes
    [242, 24, 2, 97, 0, 0], // V8 (49x49) -> hasta 192 bytes
    [292, 30, 2, 116, 0, 0],// V9 (53x53) -> hasta 230 bytes
    [346, 18, 2, 68, 2, 69] // V10 (57x57) -> hasta 271 bytes
];

const ALIGNMENT_COORDS = [
    [],
    [],
    [6, 18],
    [6, 22],
    [6, 26],
    [6, 30],
    [6, 34],
    [6, 22, 38],
    [6, 24, 42],
    [6, 26, 46],
    [6, 28, 50]
];

// Tablas de Galois Field GF(256) con polinomio 0x11d
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
    let x = 1;
    for (let i = 0; i < 255; i++) {
        GF_EXP[i] = x;
        GF_LOG[x] = i;
        x <<= 1;
        if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) {
        GF_EXP[i] = GF_EXP[i - 255];
    }
})();

function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
    let poly = new Uint8Array([1]);
    for (let i = 0; i < degree; i++) {
        const next = new Uint8Array(poly.length + 1);
        const factor = GF_EXP[i];
        for (let j = 0; j < poly.length; j++) {
            next[j] ^= poly[j];
            next[j + 1] ^= gfMul(poly[j], factor);
        }
        poly = next;
    }
    return poly;
}

function rsEncode(data, ecLen) {
    const gen = rsGeneratorPoly(ecLen);
    const rem = new Uint8Array(ecLen);
    for (let i = 0; i < data.length; i++) {
        const factor = data[i] ^ rem[0];
        for (let j = 0; j < ecLen - 1; j++) {
            rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
        }
        rem[ecLen - 1] = gfMul(gen[ecLen], factor);
    }
    return rem;
}

function selectVersion(byteLen) {
    for (let v = 1; v <= 10; v++) {
        const [, , b1, d1, b2, d2] = VERSION_TABLE_L[v];
        const totalDataCw = b1 * d1 + b2 * d2;
        const headerBits = v <= 9 ? 4 + 8 : 4 + 16;
        const maxBytes = Math.floor((totalDataCw * 8 - headerBits) / 8);
        if (byteLen <= maxBytes) return v;
    }
    throw new Error('Texto demasiado largo para el generador QR (máximo ~270 bytes)');
}

function buildCodewords(bytes, version) {
    const [, ecCw, b1, d1, b2, d2] = VERSION_TABLE_L[version];
    const totalDataCw = b1 * d1 + b2 * d2;
    const bits = [];

    const pushBits = (val, len) => {
        for (let i = len - 1; i >= 0; i--) {
            bits.push((val >>> i) & 1);
        }
    };

    // Modo Byte = 0100
    pushBits(0b0100, 4);
    pushBits(bytes.length, version <= 9 ? 8 : 16);
    for (const b of bytes) pushBits(b, 8);

    const maxBits = totalDataCw * 8;
    const term = Math.min(4, maxBits - bits.length);
    pushBits(0, term);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCw = new Uint8Array(totalDataCw);
    for (let i = 0; i < bits.length / 8; i++) {
        let byte = 0;
        for (let b = 0; b < 8; b++) byte = (byte << 1) | bits[i * 8 + b];
        dataCw[i] = byte;
    }

    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    for (let i = bits.length / 8; i < totalDataCw; i++) {
        dataCw[i] = padBytes[padIdx % 2];
        padIdx++;
    }

    const dataBlocks = [];
    const ecBlocks = [];
    let offset = 0;
    for (let i = 0; i < b1; i++) {
        const block = dataCw.slice(offset, offset + d1);
        offset += d1;
        dataBlocks.push(block);
        ecBlocks.push(rsEncode(block, ecCw));
    }
    for (let i = 0; i < b2; i++) {
        const block = dataCw.slice(offset, offset + d2);
        offset += d2;
        dataBlocks.push(block);
        ecBlocks.push(rsEncode(block, ecCw));
    }

    const interleaved = [];
    const maxDataLen = Math.max(d1, d2);
    for (let col = 0; col < maxDataLen; col++) {
        for (const blk of dataBlocks) {
            if (col < blk.length) interleaved.push(blk[col]);
        }
    }
    for (let col = 0; col < ecCw; col++) {
        for (const blk of ecBlocks) {
            interleaved.push(blk[col]);
        }
    }

    return interleaved;
}

function createMatrix(version) {
    const size = 17 + version * 4;
    const modules = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunctionModule = (r, c, dark) => {
        if (r < 0 || r >= size || c < 0 || c >= size) return;
        modules[r][c] = dark ? 1 : 0;
        isFunc[r][c] = 1;
    };

    const drawFinder = (top, left) => {
        for (let dr = -1; dr <= 7; dr++) {
            for (let dc = -1; dc <= 7; dc++) {
                const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
                const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
                const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
                setFunctionModule(top + dr, left + dc, inside && (border || core));
            }
        }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 8; i < size - 8; i++) {
        setFunctionModule(6, i, i % 2 === 0);
        setFunctionModule(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const coords = ALIGNMENT_COORDS[version];
    for (const r of coords) {
        for (const c of coords) {
            if ((r === 6 && c === 6) || (r === 6 && c === size - 7) || (r === size - 7 && c === 6)) continue;
            for (let dr = -2; dr <= 2; dr++) {
                for (let dc = -2; dc <= 2; dc++) {
                    const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
                    setFunctionModule(r + dr, c + dc, dark);
                }
            }
        }
    }

    // Reserve format information areas & dark module
    for (let i = 0; i <= 8; i++) {
        if (i !== 6) {
            setFunctionModule(8, i, false);
            setFunctionModule(i, 8, false);
        }
    }
    for (let i = 0; i < 8; i++) {
        setFunctionModule(8, size - 1 - i, false);
        setFunctionModule(size - 1 - i, 8, false);
    }
    setFunctionModule(size - 8, 8, true);

    if (version >= 7) {
        let rem = version;
        for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
        const vBits = (version << 12) | rem;
        for (let i = 0; i < 18; i++) {
            const bit = ((vBits >>> i) & 1) !== 0;
            const a = size - 11 + (i % 3);
            const b = Math.floor(i / 3);
            setFunctionModule(a, b, bit);
            setFunctionModule(b, a, bit);
        }
    }

    return { size, modules, isFunc };
}

function drawFormatBits(modules, size, mask) {
    // Nivel L = 01
    const data = (0b01 << 3) | mask;
    let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412;

    for (let i = 0; i <= 5; i++) modules[8][i] = (bits >>> i) & 1;
    modules[8][7] = (bits >>> 6) & 1;
    modules[8][8] = (bits >>> 7) & 1;
    modules[7][8] = (bits >>> 8) & 1;
    for (let i = 9; i < 15; i++) modules[14 - i][8] = (bits >>> i) & 1;

    for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = (bits >>> i) & 1;
    for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = (bits >>> i) & 1;
    modules[size - 8][8] = 1;
}

export function generarMatrizQR(texto) {
    const bytes = Buffer.from(String(texto || ''), 'utf8');
    const version = selectVersion(bytes.length);
    const codewords = buildCodewords(bytes, version);
    const { size, modules, isFunc } = createMatrix(version);

    let bitIdx = 0;
    const totalBits = codewords.length * 8;

    // Recorrido en zig-zag de derecha a izquierda en pares de columnas
    for (let right = size - 1; right >= 1; right -= 2) {
        if (right === 6) right = 5;
        for (let vert = 0; vert < size; vert++) {
            for (let j = 0; j < 2; j++) {
                const c = right - j;
                const upward = ((right + 1) & 2) === 0;
                const r = upward ? size - 1 - vert : vert;
                if (!isFunc[r][c] && bitIdx < totalBits) {
                    const bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
                    modules[r][c] = bit;
                    bitIdx++;
                }
            }
        }
    }

    // Aplicar máscara 0: (r + c) % 2 === 0
    const mask = 0;
    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            if (!isFunc[r][c] && (r + c) % 2 === 0) {
                modules[r][c] ^= 1;
            }
        }
    }

    drawFormatBits(modules, size, mask);
    return { size, modules };
}

export function generarSvgQR(texto, { margin = 4, darkColor = '#071019', lightColor = '#ffffff' } = {}) {
    const { size, modules } = generarMatrizQR(texto);
    const viewSize = size + margin * 2;
    let paths = '';

    for (let r = 0; r < size; r++) {
        for (let c = 0; c < size; c++) {
            if (modules[r][c]) {
                paths += `M${c + margin},${r + margin}h1v1h-1z`;
            }
        }
    }

    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" shape-rendering="crispEdges" role="img" aria-label="Código QR de acceso Demo">
  <rect width="${viewSize}" height="${viewSize}" fill="${lightColor}" rx="2"/>
  <path d="${paths}" fill="${darkColor}"/>
</svg>`;
}
