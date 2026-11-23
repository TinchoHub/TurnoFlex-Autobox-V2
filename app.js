import 'dotenv/config';
import express from 'express';
import http from 'http';               // 1. Importar http nativo
import { Server } from 'socket.io';   // 2. Importar Socket.io
import path from 'path';
import { fileURLToPath } from 'url';
import cookieParser from 'cookie-parser';
import jwt from 'jsonwebtoken';
import Usuario from './models/Usuario.js'
import iaRutas from './routes/iaRoutes.js';
import usuarioRoutes from './routes/usuarioRoutes.js';

import conectarDB from './config/db.js';
import errorHandler from './middlewares/errorHandler.js';
import { protegerApi, obtenerPermisosPorRol } from './middlewares/authMiddleware.js';
import { ejecutarEnContextoDemo, obtenerSesionDemo } from './services/demoSessionStore.js';

import clientesRutas from './routes/clientesRoutes.js';
import vehiculosRutas from './routes/vehiculosRoutes.js';
import turnosRutas from './routes/turnosRoutes.js';
import turnoflexRutas from './routes/turnoflexRoutes.js';
import vistasRutas from './routes/vistas.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);  // 3. Crear el servidor HTTP con Express
// Vercel ejecuta funciones serverless, que no admiten conexiones WebSocket persistentes:
// en ese entorno las notificaciones en tiempo real quedan deshabilitadas.
const enVercel = Boolean(process.env.VERCEL);
const io = enVercel ? null : new Server(server);  // 4. Inicializar Socket.io sobre el servidor

const PORT = process.env.PORT || 3000;

app.set('view engine', 'pug');
app.set('views', path.join(__dirname, 'views'));

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

// 5. Inyectar 'io' en cada petición para poder emitir eventos desde los controladores
app.use((req, res, next) => {
    req.io = io;
    res.locals.socketsHabilitados = Boolean(io);
    next();
});

// Middleware global de usuario y Modo Demo (aislado por sesión en memoria)
app.use(async (req, res, next) => {
    // Si cualquier enlace entra con ?demo=1 (ej. desde un código QR), activar el Modo Demo automáticamente
    if (req.query?.demo === '1' && !req.path.startsWith('/demo')) {
        const rolParam = req.query.rol ? `?rol=${encodeURIComponent(req.query.rol)}` : '';
        return res.redirect(`/demo${rolParam}`);
    }

    const token = req.cookies?.token;
    res.locals.usuario = null;
    res.locals.permisos = null;
    res.locals.esDemo = false;

    if (token) {
        try {
            const payload = jwt.verify(token, process.env.JWT_SECRET);

            // Caso 1: Sesión en Modo Demo (no toca MongoDB, opera en memoria aislada por demoSid)
            if (payload.esDemo && payload.demoSid) {
                const sesion = obtenerSesionDemo(payload.demoSid, payload.id);
                const rolActual = sesion.rolVista || payload.rol || 'admin';
                const usuarioDemo = {
                    _id: payload.id,
                    username: 'usuario_demo',
                    nombre: 'Usuario Demo',
                    rol: rolActual,
                    sucursalId: 'norte',
                    mecanicoId: 'm1',
                    activo: true,
                    esDemo: true,
                    demoSid: payload.demoSid
                };

                req.usuario = usuarioDemo;
                res.locals.usuario = usuarioDemo;
                res.locals.esDemo = true;
                res.locals.permisos = obtenerPermisosPorRol(usuarioDemo.rol);

                return ejecutarEnContextoDemo(
                    { esDemo: true, demoSid: payload.demoSid },
                    () => next()
                );
            }

            // Caso 2: Sesión estándar contra MongoDB
            await conectarDB();
            const usuario = await Usuario.findById(payload.id).select('-password');
            if (usuario && usuario.activo) {
                req.usuario = usuario;
                res.locals.usuario = usuario;
                res.locals.permisos = obtenerPermisosPorRol(usuario.rol);
            } else {
                res.clearCookie('token');
            }
        } catch (error) {
            res.clearCookie('token');
        }
    }

    // Rutas que no requieren conexión a MongoDB (inicio de demo, QR y healthcheck)
    const rutasSinDB = ['/demo', '/qr-demo', '/qr-demo.svg', '/health'];
    if (rutasSinDB.some((r) => req.path.startsWith(r))) {
        return next();
    }

    try {
        await conectarDB();
        next();
    } catch (error) {
        next(error);
    }
});

// Eventos básicos de conexión de WebSocket
io?.on('connection', (socket) => {
    console.log(`[WebSocket] Cliente conectado con ID: ${socket.id}`);

    socket.on('disconnect', () => {
        console.log(`[WebSocket] Cliente desconectado: ${socket.id}`);
    });
});

// Chequeo de salud para la plataforma de despliegue (público)
app.get('/health', (req, res) => res.json({ estado: 'ok' }));

// Rutas
// La API REST exige sesión válida (JWT en cookie); /api/ia lo valida en su propio router
app.use('/api/clientes', protegerApi, clientesRutas);
app.use('/api/vehiculos', protegerApi, vehiculosRutas);
app.use('/api/turnos', protegerApi, turnosRutas);
app.use('/api/turnoflex', protegerApi, turnoflexRutas);
app.use('/api/ia', iaRutas);
app.use('/usuarios', usuarioRoutes);
app.use('/', vistasRutas);


// 404 y Errores
app.use((req, res) => {
    res.status(404).render('404', { 
        titulo: 'Página no encontrada',
        mensaje: 'El recurso solicitado no existe' 
    });
});
app.use(errorHandler);

// Inicio local: en Vercel no se abre un puerto, la plataforma invoca la app exportada
const iniciarServidor = async () => {
    try {
        await conectarDB();
        server.listen(PORT, () => {
            console.log(`Servidor en http://localhost:${PORT}`);
        });
    } catch (error) {
        console.error('No se pudo iniciar el servidor:', error.message);
        process.exit(1);
    }
};

if (!enVercel && process.env.NODE_ENV !== 'test') iniciarServidor();

export default app;
