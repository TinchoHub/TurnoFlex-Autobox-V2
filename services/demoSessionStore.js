import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose from 'mongoose';
import { obtenerServicio, refreshPackStatus } from './turnoflexEngine.js';

export const demoContext = new AsyncLocalStorage();

// Almacén en memoria aislado por cada visitante Demo (demoSid)
// Nada de lo que ocurre aquí se escribe jamás en MongoDB Atlas.
const sesionesDemo = new Map();
const DEMO_TTL_MS = 2 * 60 * 60 * 1000; // 2 horas de inactividad máxima

const MODEL_REFS = {
    Vehiculo: { clienteId: 'Cliente' },
    Turno: { clienteId: 'Cliente', vehiculoId: 'Vehiculo', packId: 'Pack' },
    Pack: { clienteId: 'Cliente' },
    Congelamiento: { packId: 'Pack' },
    Alerta: { turnoId: 'Turno', packId: 'Pack' },
    Usuario: { clienteId: 'Cliente' }
};

export function esModoDemo() {
    return Boolean(demoContext.getStore()?.esDemo);
}

export function obtenerDemoSid() {
    return demoContext.getStore()?.demoSid || null;
}

export function ejecutarEnContextoDemo(contexto, fn) {
    return demoContext.run(contexto, fn);
}

function limpiarSesionesExpiradas() {
    const ahora = Date.now();
    for (const [sid, sesion] of sesionesDemo.entries()) {
        if (ahora - sesion.ultimoAcceso > DEMO_TTL_MS) {
            sesionesDemo.delete(sid);
        }
    }
}

function crearSemillaEnMemoria(demoUserId) {
    const oid = () => new mongoose.Types.ObjectId();
    const ahora = new Date();

    const c1 = {
        _id: oid(),
        nombre: 'Ana',
        apellido: 'Gómez',
        telefono: '11-4555-0101',
        email: 'ana.gomez@mail.com',
        tipo: 'particular',
        empresa: '',
        activo: true,
        createdAt: ahora,
        updatedAt: ahora
    };
    const c2 = {
        _id: oid(),
        nombre: 'Martín',
        apellido: 'Duarte',
        telefono: '11-4555-0102',
        email: 'mduarte@mail.com',
        tipo: 'particular',
        empresa: '',
        activo: true,
        createdAt: ahora,
        updatedAt: ahora
    };
    const c3 = {
        _id: oid(),
        nombre: 'Flota',
        apellido: 'ABC',
        telefono: '11-4555-0103',
        email: 'flota@distribuidoraabc.com',
        tipo: 'flota',
        empresa: 'Distribuidora ABC',
        activo: true,
        createdAt: ahora,
        updatedAt: ahora
    };
    const c4 = {
        _id: oid(),
        nombre: 'Reparto',
        apellido: 'Sur',
        telefono: '11-4555-0104',
        email: 'ops@repartosur.com',
        tipo: 'flota',
        empresa: 'Reparto Sur',
        activo: true,
        createdAt: ahora,
        updatedAt: ahora
    };

    const mkVeh = (clienteId, patente, marca, modelo, anio) => ({
        _id: oid(),
        clienteId,
        patente,
        marca,
        modelo,
        anio,
        activo: true,
        createdAt: ahora,
        updatedAt: ahora
    });

    const v1 = mkVeh(c1._id, 'AB 123 CD', 'Volkswagen', 'Gol Trend', 2016);
    const v2 = mkVeh(c1._id, 'AD 890 EF', 'Toyota', 'Etios', 2019);
    const v3 = mkVeh(c2._id, 'AF 445 GH', 'Ford', 'Focus', 2014);
    const v4 = mkVeh(c3._id, 'AA 101 FL', 'Fiat', 'Fiorino', 2018);
    const v5 = mkVeh(c3._id, 'AA 102 FL', 'Fiat', 'Fiorino', 2018);
    const v6 = mkVeh(c3._id, 'AA 103 FL', 'Peugeot', 'Partner', 2017);
    const v7 = mkVeh(c3._id, 'AA 104 FL', 'Renault', 'Kangoo', 2015);
    const v8 = mkVeh(c3._id, 'AA 105 FL', 'Fiat', 'Fiorino', 2020);
    const v9 = mkVeh(c3._id, 'AA 106 FL', 'Citroën', 'Berlingo', 2016);
    const v10 = mkVeh(c4._id, 'AC 220 RS', 'Chevrolet', 'Montana', 2013);

    const p1 = {
        _id: oid(),
        clienteId: c3._id,
        nombre: 'Pack Flota 10',
        creditosTotales: 10,
        creditosUsados: 6,
        fechaInicio: '2026-08-01',
        fechaFin: '2026-12-31',
        estado: 'activo',
        montoPagado: 520000,
        pagadoEn: '2026-08-01T12:00:00',
        activo: true,
        createdAt: ahora,
        updatedAt: ahora
    };
    const p2 = {
        _id: oid(),
        clienteId: c4._id,
        nombre: 'Pack Flota 10',
        creditosTotales: 10,
        creditosUsados: 1,
        fechaInicio: '2026-07-01',
        fechaFin: '2026-08-31',
        estado: 'vencido',
        montoPagado: 520000,
        pagadoEn: '2026-07-01T12:00:00',
        activo: true,
        createdAt: ahora,
        updatedAt: ahora
    };
    const p3 = {
        _id: oid(),
        clienteId: c3._id,
        nombre: 'Pack Flota 10 · Q4',
        creditosTotales: 10,
        creditosUsados: 0,
        fechaInicio: '2026-10-01',
        fechaFin: '2026-12-31',
        estado: 'activo',
        montoPagado: 520000,
        pagadoEn: '2026-09-02T10:00:00',
        activo: true,
        createdAt: ahora,
        updatedAt: ahora
    };

    const crearDatoTurno = (codigo, cliente, vehiculo, servicioId, sucursalId, mecanicoId, boxId, fecha, horaNum, estado, tipoPago, montoPagado, pack = null, seniaPerdida = 0) => {
        const srv = obtenerServicio(servicioId);
        const hora = `${String(horaNum).padStart(2, '0')}:00`;
        const start = new Date(`${fecha}T${hora}:00`);
        const end = new Date(start.getTime() + srv.durationMin * 60_000);
        const activo = !['cancelado', 'cancelacion_tardia'].includes(estado);
        return {
            _id: oid(),
            codigo,
            clienteId: cliente._id,
            vehiculoId: vehiculo._id,
            servicio: srv.name,
            servicioId: srv.id,
            sucursalId,
            mecanicoId,
            boxId,
            fecha,
            hora,
            duracionMin: srv.durationMin,
            inicio: start.toISOString(),
            fin: end.toISOString(),
            estado,
            tipoPago,
            packId: pack ? pack._id : null,
            montoPagado,
            seniaPerdida,
            activo,
            createdAt: ahora,
            updatedAt: ahora
        };
    };

    const turnos = [
        crearDatoTurno('AB-00001', c1, v1, 'aceite', 'norte', 'm1', 'b1', '2026-08-12', 9, 'completado', 'individual', 45000),
        crearDatoTurno('AB-00002', c1, v1, 'revision', 'norte', 'm2', 'b1', '2026-08-28', 10, 'no_show', 'individual', 10000, null, 10000),
        crearDatoTurno('AB-00003', c2, v3, 'frenos', 'oeste', 'm3', 'b3', '2026-08-18', 11, 'completado', 'individual', 88000),
        crearDatoTurno('AB-00004', c3, v4, 'preventivo', 'norte', 'm1', 'b1', '2026-08-05', 8, 'completado', 'pack', 0, p1),
        crearDatoTurno('AB-00005', c3, v5, 'aceite', 'norte', 'm1', 'b1', '2026-08-14', 14, 'completado', 'pack', 0, p1),
        crearDatoTurno('AB-00006', c3, v6, 'alineacion', 'oeste', 'm3', 'b4', '2026-08-20', 9, 'completado', 'pack', 0, p1),
        crearDatoTurno('AB-00007', c3, v7, 'preventivo', 'caba', 'm5', 'b5', '2026-08-26', 10, 'completado', 'pack', 0, p1),
        crearDatoTurno('AB-00008', c4, v10, 'revision', 'oeste', 'm4', 'b3', '2026-08-10', 9, 'completado', 'pack', 0, p2),
        crearDatoTurno('AB-00009', c2, v3, 'diagnostico', 'oeste', 'm4', 'b4', '2026-09-02', 15, 'cancelacion_tardia', 'individual', 0, null, 6000),
        crearDatoTurno('AB-00010', c1, v2, 'bateria', 'caba', 'm6', 'b5', '2026-09-03', 11, 'completado', 'individual', 28000),
        crearDatoTurno('AB-00011', c3, v8, 'preventivo', 'norte', 'm1', 'b1', '2026-09-08', 9, 'confirmado', 'pack', 0, p1),
        crearDatoTurno('AB-00012', c1, v1, 'alineacion', 'norte', 'm2', 'b2', '2026-09-09', 10, 'confirmado', 'individual', 7000),
        crearDatoTurno('AB-00013', c3, v9, 'aceite', 'caba', 'm6', 'b6', '2026-09-10', 8, 'confirmado', 'pack', 0, p1),
        crearDatoTurno('AB-00014', c2, v3, 'suspension', 'oeste', 'm3', 'b3', '2026-09-04', 8, 'no_show', 'individual', 0, null, 18000),
        crearDatoTurno('AB-00015', c1, v2, 'revision', 'caba', 'm5', 'b5', '2026-09-01', 9, 'completado', 'individual', 62000),
        crearDatoTurno('AB-00016', c4, v10, 'aceite', 'oeste', 'm3', 'b3', '2026-08-22', 13, 'cancelado', 'individual', 0),
        crearDatoTurno('AB-00017', c3, v4, 'preventivo', 'norte', 'm2', 'b1', '2026-09-11', 14, 'pendiente', 'pack', 0, p1),
        crearDatoTurno('AB-00018', c1, v1, 'diagnostico', 'norte', 'm1', 'b2', '2026-09-07', 15, 'en_atencion', 'individual', 35000)
    ];

    const a12 = turnos.find((t) => t.codigo === 'AB-00012');

    const congelamientos = [
        {
            _id: oid(),
            packId: p2._id,
            solicitadoPor: 'Distribuidora ABC',
            aprobadoPor: 'Jorge Palacios',
            dias: 15,
            motivo: 'Parada de flota por recambio de seguros',
            estado: 'rechazado',
            nuevaFechaFin: '',
            createdAt: ahora,
            updatedAt: ahora
        }
    ];

    const excepciones = [
        {
            _id: oid(),
            solicitadoPor: 'Diego Rivas',
            sucursalId: 'norte',
            motivo: 'Cliente habitual pide sobreturno. Hay elevador ocupado a las 17.',
            estado: 'pendiente',
            resueltoPor: '',
            createdAt: ahora,
            updatedAt: ahora
        }
    ];

    const auditoria = [
        {
            _id: oid(),
            actor: 'Usuario Demo',
            accion: 'sistema',
            detalle: 'Sesión interactiva en Modo Demo iniciada (aislada en memoria, sin escritura en MongoDB)',
            fecha: ahora,
            createdAt: ahora,
            updatedAt: ahora
        }
    ];

    const alertas = [
        {
            _id: oid(),
            canal: 'portal',
            destinatario: 'ana.gomez@mail.com',
            tipo: 'turno_24h',
            mensaje: 'Recordatorio turno AB-00012 · 09/09 10:00 Norte',
            resultado: 'enviado',
            turnoId: a12?._id || null,
            packId: null,
            fecha: new Date('2026-09-07T08:00:00'),
            createdAt: ahora,
            updatedAt: ahora
        },
        {
            _id: oid(),
            canal: 'email',
            destinatario: 'flota@distribuidoraabc.com',
            tipo: 'pack_7d',
            mensaje: 'Pack Flota 10 vence pronto · créditos restantes disponibles',
            resultado: 'enviado',
            turnoId: null,
            packId: p1._id,
            fecha: new Date('2026-09-06T09:00:00'),
            createdAt: ahora,
            updatedAt: ahora
        }
    ];

    const idDemo = demoUserId ? new mongoose.Types.ObjectId(demoUserId) : oid();
    const usuarios = [
        {
            _id: idDemo,
            username: 'usuario_demo',
            nombre: 'Usuario Demo',
            rol: 'admin',
            sucursalId: 'norte',
            mecanicoId: 'm1',
            clienteId: c1._id,
            activo: true,
            esDemo: true,
            createdAt: ahora,
            updatedAt: ahora
        },
        { _id: oid(), username: 'admin', nombre: 'Administrador AutoBox', rol: 'admin', sucursalId: 'norte', activo: true, createdAt: ahora, updatedAt: ahora },
        { _id: oid(), username: 'gerencia', nombre: 'Elena Varela (Gerencia)', rol: 'gerencia', sucursalId: 'norte', activo: true, createdAt: ahora, updatedAt: ahora },
        { _id: oid(), username: 'coordinador', nombre: 'Jorge Palacios (Coordinador Norte)', rol: 'coordinador', sucursalId: 'norte', activo: true, createdAt: ahora, updatedAt: ahora },
        { _id: oid(), username: 'recepcion', nombre: 'Lucía Benítez (Recepción Norte)', rol: 'recepcion', sucursalId: 'norte', activo: true, createdAt: ahora, updatedAt: ahora },
        { _id: oid(), username: 'mecanico', nombre: 'Diego Rivas (Mecánico Norte)', rol: 'mecanico', sucursalId: 'norte', mecanicoId: 'm1', activo: true, createdAt: ahora, updatedAt: ahora },
        { _id: oid(), username: 'cliente', nombre: 'Ana Gómez (Cliente)', rol: 'cliente', sucursalId: 'norte', clienteId: c1._id, activo: true, createdAt: ahora, updatedAt: ahora }
    ];

    return {
        Cliente: [c1, c2, c3, c4],
        Vehiculo: [v1, v2, v3, v4, v5, v6, v7, v8, v9, v10],
        Pack: [p1, p2, p3],
        Turno: turnos,
        Congelamiento: congelamientos,
        Excepcion: excepciones,
        Auditoria: auditoria,
        Alerta: alertas,
        Usuario: usuarios
    };
}

export function obtenerSesionDemo(demoSid, demoUserId = null) {
    limpiarSesionesExpiradas();
    const sid = demoSid || 'default-demo';
    if (!sesionesDemo.has(sid)) {
        sesionesDemo.set(sid, {
            creadoEn: Date.now(),
            ultimoAcceso: Date.now(),
            rolVista: 'admin',
            colecciones: crearSemillaEnMemoria(demoUserId)
        });
    }
    const sesion = sesionesDemo.get(sid);
    sesion.ultimoAcceso = Date.now();
    return sesion;
}

export function reiniciarSesionDemo(demoSid, demoUserId = null) {
    const sid = demoSid || 'default-demo';
    const rolPrevio = sesionesDemo.get(sid)?.rolVista || 'admin';
    sesionesDemo.set(sid, {
        creadoEn: Date.now(),
        ultimoAcceso: Date.now(),
        rolVista: rolPrevio,
        colecciones: crearSemillaEnMemoria(demoUserId)
    });
    return sesionesDemo.get(sid);
}

export function destruirSesionDemo(demoSid) {
    if (demoSid && sesionesDemo.has(demoSid)) {
        sesionesDemo.delete(demoSid);
        return true;
    }
    return false;
}

export function cambiarRolSesionDemo(demoSid, nuevoRol) {
    const rolesValidos = ['admin', 'gerencia', 'coordinador', 'recepcion', 'mecanico', 'cliente', 'operador'];
    const rol = rolesValidos.includes(nuevoRol) ? nuevoRol : 'admin';
    const sesion = obtenerSesionDemo(demoSid);
    sesion.rolVista = rol;
    const usrDemo = sesion.colecciones.Usuario.find((u) => u.username === 'usuario_demo');
    if (usrDemo) {
        usrDemo.rol = rol;
    }
    return rol;
}

// =========================================================
// MOTOR DE CONSULTAS EN MEMORIA COMPATIBLE CON MONGOOSE
// =========================================================

function idStr(val) {
    if (val === null || val === undefined) return '';
    if (typeof val === 'object' && val._id !== undefined) return String(val._id);
    return String(val);
}

function matchesFilter(doc, filter = {}) {
    if (!filter || Object.keys(filter).length === 0) return true;
    for (const [key, cond] of Object.entries(filter)) {
        const docVal = doc[key];
        if (cond && typeof cond === 'object' && !(cond instanceof mongoose.Types.ObjectId) && !(cond instanceof Date)) {
            if ('$ne' in cond) {
                if (cond.$ne === null) {
                    if (docVal === null || docVal === undefined) return false;
                } else if (idStr(docVal) === idStr(cond.$ne)) {
                    return false;
                }
            }
            if ('$in' in cond && Array.isArray(cond.$in)) {
                const strSet = cond.$in.map(idStr);
                if (!strSet.includes(idStr(docVal))) return false;
            }
        } else if (key === '_id' || key.endsWith('Id')) {
            if (cond === null) {
                if (docVal !== null && docVal !== undefined) return false;
            } else if (idStr(docVal) !== idStr(cond)) {
                return false;
            }
        } else {
            if (docVal !== cond) return false;
        }
    }
    return true;
}

function attachDocMethods(obj, collection, RealModel, modelName) {
    if (!obj || typeof obj !== 'object') return obj;

    Object.defineProperty(obj, 'toObject', {
        value() {
            const copy = { ...this };
            return copy;
        },
        enumerable: false,
        configurable: true
    });

    Object.defineProperty(obj, 'toJSON', {
        value() {
            return this.toObject();
        },
        enumerable: false,
        configurable: true
    });

    Object.defineProperty(obj, 'save', {
        async value() {
            // Preparar datos planos con ObjectIds des-poblados para validar contra el schema
            const plain = { ...this };
            const refs = MODEL_REFS[modelName] || {};
            for (const refField of Object.keys(refs)) {
                if (plain[refField] && typeof plain[refField] === 'object' && plain[refField]._id) {
                    plain[refField] = plain[refField]._id;
                }
            }

            if (RealModel) {
                const tempDoc = new RealModel(plain);
                await tempDoc.validate();
            }

            this.updatedAt = new Date();
            const idx = collection.findIndex((item) => idStr(item._id) === idStr(this._id));
            const toStore = { ...plain, updatedAt: this.updatedAt };
            if (idx >= 0) {
                collection[idx] = toStore;
            } else {
                collection.push(toStore);
            }
            return this;
        },
        enumerable: false,
        configurable: true
    });

    if (modelName === 'Usuario') {
        Object.defineProperty(obj, 'compararPassword', {
            async value() {
                return true;
            },
            enumerable: false,
            configurable: true
        });
    }

    return obj;
}

function applyPopulate(doc, popSpecs, colecciones, modelName) {
    if (!doc || !popSpecs.length) return doc;
    const refs = MODEL_REFS[modelName] || {};

    for (const spec of popSpecs) {
        const pathName = typeof spec === 'string' ? spec : spec.path;
        const targetModel = refs[pathName];
        if (!targetModel || !doc[pathName]) continue;

        const targetId = idStr(doc[pathName]);
        const targetCol = colecciones[targetModel] || [];
        const found = targetCol.find((item) => idStr(item._id) === targetId);
        if (found) {
            let populatedObj = { ...found };
            if (typeof spec === 'object' && spec.populate) {
                const nestedSpecs = Array.isArray(spec.populate) ? spec.populate : [spec.populate];
                populatedObj = applyPopulate(populatedObj, nestedSpecs, colecciones, targetModel);
            }
            doc[pathName] = populatedObj;
        }
    }
    return doc;
}

function createDemoQuery({ colecciones, modelName, RealModel, filter = {}, single = false }) {
    const popSpecs = [];
    let sortSpec = null;
    let limitNum = null;
    let selectSpec = null;

    const query = {
        populate(pathOrObj, select) {
            if (typeof pathOrObj === 'string') {
                popSpecs.push({ path: pathOrObj, select });
            } else if (pathOrObj && typeof pathOrObj === 'object') {
                popSpecs.push(pathOrObj);
            }
            return query;
        },
        sort(spec) {
            sortSpec = spec;
            return query;
        },
        limit(n) {
            limitNum = Number(n);
            return query;
        },
        select(spec) {
            selectSpec = spec;
            return query;
        },
        lean() {
            return query;
        },
        async exec() {
            const collection = colecciones[modelName] || [];
            if (filter._id !== undefined && filter._id !== null && !mongoose.Types.ObjectId.isValid(idStr(filter._id))) {
                const castErr = new mongoose.Error.CastError('ObjectId', filter._id, '_id');
                throw castErr;
            }

            let results = collection
                .filter((item) => matchesFilter(item, filter))
                .map((item) => ({ ...item }));

            if (sortSpec && typeof sortSpec === 'object') {
                const entries = Object.entries(sortSpec);
                results.sort((a, b) => {
                    for (const [field, dir] of entries) {
                        const va = a[field] instanceof Date ? a[field].getTime() : a[field];
                        const vb = b[field] instanceof Date ? b[field].getTime() : b[field];
                        if (va < vb) return -1 * dir;
                        if (va > vb) return 1 * dir;
                    }
                    return 0;
                });
            }

            if (limitNum && limitNum > 0) {
                results = results.slice(0, limitNum);
            }

            results = results.map((item) => {
                const pop = applyPopulate(item, popSpecs, colecciones, modelName);
                if (selectSpec === '-password') {
                    delete pop.password;
                }
                return attachDocMethods(pop, collection, RealModel, modelName);
            });

            if (single) {
                return results[0] || null;
            }
            return results;
        },
        then(onFulfilled, onRejected) {
            return query.exec().then(onFulfilled, onRejected);
        },
        catch(onRejected) {
            return query.exec().catch(onRejected);
        }
    };

    return query;
}

function checkUniqueConstraints(collection, modelName, candidate, ignoreId = null) {
    const duplicateError = (field, val) => {
        const err = new Error(`E11000 duplicate key error collection: autobox.${modelName.toLowerCase()}s`);
        err.code = 11000;
        err.keyValue = { [field]: val };
        return err;
    };

    for (const existing of collection) {
        if (ignoreId && idStr(existing._id) === idStr(ignoreId)) continue;
        if (modelName === 'Cliente' && existing.email === candidate.email) {
            throw duplicateError('email', candidate.email);
        }
        if (modelName === 'Vehiculo' && existing.patente === candidate.patente) {
            throw duplicateError('patente', candidate.patente);
        }
        if (modelName === 'Usuario' && existing.username === candidate.username) {
            throw duplicateError('username', candidate.username);
        }
        if (
            modelName === 'Turno' &&
            existing.activo &&
            candidate.activo &&
            existing.fecha === candidate.fecha &&
            existing.hora === candidate.hora
        ) {
            throw duplicateError('hora', `${candidate.fecha} ${candidate.hora}`);
        }
    }
}

async function buildValidatedDoc(RealModel, collection, modelName, rawData) {
    const temp = new RealModel(rawData);
    await temp.validate();

    const plain = temp.toObject();
    const ahora = new Date();
    plain.createdAt = plain.createdAt || ahora;
    plain.updatedAt = ahora;

    checkUniqueConstraints(collection, modelName, plain);
    return plain;
}

export function wrapModelForDemo(RealModel, modelName) {
    const getCol = () => {
        const sid = obtenerDemoSid();
        const sesion = obtenerSesionDemo(sid);
        return { colecciones: sesion.colecciones, collection: sesion.colecciones[modelName] };
    };

    const demoMethods = {
        find(filter = {}) {
            const { colecciones } = getCol();
            return createDemoQuery({ colecciones, modelName, RealModel, filter, single: false });
        },
        findOne(filter = {}) {
            const { colecciones } = getCol();
            return createDemoQuery({ colecciones, modelName, RealModel, filter, single: true });
        },
        findById(id) {
            const { colecciones } = getCol();
            return createDemoQuery({ colecciones, modelName, RealModel, filter: { _id: id }, single: true });
        },
        async create(data) {
            const { collection } = getCol();
            if (Array.isArray(data)) {
                return demoMethods.insertMany(data);
            }
            const plain = await buildValidatedDoc(RealModel, collection, modelName, data);
            collection.push(plain);
            return attachDocMethods({ ...plain }, collection, RealModel, modelName);
        },
        async insertMany(arr = []) {
            const { collection } = getCol();
            const inserted = [];
            for (const item of arr) {
                const plain = await buildValidatedDoc(RealModel, collection, modelName, item);
                collection.push(plain);
                inserted.push(attachDocMethods({ ...plain }, collection, RealModel, modelName));
            }
            return inserted;
        },
        async findOneAndUpdate(filter, update, options = {}) {
            const { collection } = getCol();
            if (filter._id !== undefined && !mongoose.Types.ObjectId.isValid(idStr(filter._id))) {
                throw new mongoose.Error.CastError('ObjectId', filter._id, '_id');
            }
            const idx = collection.findIndex((item) => matchesFilter(item, filter));
            if (idx === -1) return null;

            const current = collection[idx];
            const merged = { ...current, ...update, _id: current._id, updatedAt: new Date() };
            if (options.runValidators) {
                const temp = new RealModel(merged);
                await temp.validate();
                Object.assign(merged, temp.toObject(), { _id: current._id, createdAt: current.createdAt, updatedAt: new Date() });
            }
            checkUniqueConstraints(collection, modelName, merged, current._id);
            collection[idx] = merged;
            return attachDocMethods({ ...merged }, collection, RealModel, modelName);
        },
        async findByIdAndUpdate(id, update, options = {}) {
            return demoMethods.findOneAndUpdate({ _id: id }, update, options);
        },
        async deleteMany(filter = {}) {
            const { collection } = getCol();
            const remaining = collection.filter((item) => !matchesFilter(item, filter));
            const deletedCount = collection.length - remaining.length;
            collection.length = 0;
            collection.push(...remaining);
            return { deletedCount };
        },
        async countDocuments(filter = {}) {
            const { collection } = getCol();
            return collection.filter((item) => matchesFilter(item, filter)).length;
        },
        async exists(filter = {}) {
            const { collection } = getCol();
            const found = collection.find((item) => matchesFilter(item, filter));
            return found ? { _id: found._id } : null;
        }
    };

    return new Proxy(RealModel, {
        get(target, prop, receiver) {
            if (esModoDemo() && prop in demoMethods) {
                return demoMethods[prop];
            }
            const value = Reflect.get(target, prop, receiver);
            return typeof value === 'function' ? value.bind(target) : value;
        },
        construct(target, args, newTarget) {
            if (esModoDemo()) {
                const { collection } = getCol();
                const rawData = args[0] || {};
                const temp = Reflect.construct(target, args, newTarget);
                const plain = {
                    ...temp.toObject(),
                    createdAt: new Date(),
                    updatedAt: new Date()
                };
                return attachDocMethods(plain, collection, RealModel, modelName);
            }
            return Reflect.construct(target, args, newTarget);
        }
    });
}
