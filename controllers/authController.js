import crypto from 'node:crypto';
import os from 'node:os';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import Usuario from '../models/Usuario.js';
import { rutaInicioPorRol } from '../middlewares/authMiddleware.js';
import {
    obtenerSesionDemo,
    reiniciarSesionDemo,
    destruirSesionDemo,
    cambiarRolSesionDemo
} from '../services/demoSessionStore.js';
import { generarSvgQR } from '../services/qrGenerator.js';

const COOKIE_OPTS = () => ({
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 2 * 60 * 60 * 1000 // 2 horas
});

function detectarIpsRedLocal() {
    const interfaces = os.networkInterfaces();
    const ips = [];
    for (const lista of Object.values(interfaces)) {
        for (const iface of lista || []) {
            if (iface.family === 'IPv4' && !iface.internal) {
                ips.push(iface.address);
            }
        }
    }
    return ips;
}

// Mostrar vista de Login
export const renderLogin = (req, res) => {
    if (req.cookies?.token) {
        try {
            const payload = jwt.verify(req.cookies.token, process.env.JWT_SECRET);
            return res.redirect(rutaInicioPorRol(payload.rol));
        } catch (error) {
            res.clearCookie('token');
        }
    }
    res.render('login', { titulo: 'Iniciar Sesión' });
};

// Procesar Login y generar JWT en Cookie
export const procesarLogin = async (req, res, next) => {
    try {
        const { username, password } = req.body;

        if (!username || !password) {
            return res.status(400).render('login', {
                titulo: 'Iniciar Sesión',
                error: 'Por favor, complete todos los campos'
            });
        }

        // Buscar usuario en MongoDB
        const usuario = await Usuario.findOne({
            username: username.trim().toLowerCase(),
            activo: true
        });

        if (!usuario) {
            return res.status(401).render('login', {
                titulo: 'Iniciar Sesión',
                error: 'Usuario o contraseña incorrectos'
            });
        }

        // Validar contraseña con bcrypt
        const esValida = await usuario.compararPassword(password);
        if (!esValida) {
            return res.status(401).render('login', {
                titulo: 'Iniciar Sesión',
                error: 'Usuario o contraseña incorrectos'
            });
        }

        // 1. Generar token JWT
        const token = jwt.sign(
            { id: usuario._id, username: usuario.username, rol: usuario.rol },
            process.env.JWT_SECRET,
            { expiresIn: '2h' }
        );

        // 2. Guardar el token en la cookie
        res.cookie('token', token, COOKIE_OPTS());

        res.redirect(rutaInicioPorRol(usuario.rol));
    } catch (error) {
        next(error);
    }
};

// =========================================================
// MODO DEMO (ACCESO POR QR / SESIÓN AISLADA SIN MONGODB)
// =========================================================

// GET /demo -> Inicia sesión automática como "Usuario Demo" en una sesión temporal en memoria
export const iniciarModoDemo = (req, res) => {
    // Si venía de una sesión demo previa, destruirla para arrancar limpia o crear nueva
    let demoSid = crypto.randomUUID();
    let demoUserId = new mongoose.Types.ObjectId().toString();

    const rolesValidos = ['admin', 'gerencia', 'coordinador', 'recepcion', 'mecanico', 'cliente', 'operador'];
    const rolInicial = rolesValidos.includes(req.query.rol) ? req.query.rol : 'admin';

    obtenerSesionDemo(demoSid, demoUserId);
    cambiarRolSesionDemo(demoSid, rolInicial);

    const token = jwt.sign(
        {
            id: demoUserId,
            username: 'usuario_demo',
            nombre: 'Usuario Demo',
            rol: rolInicial,
            esDemo: true,
            demoSid
        },
        process.env.JWT_SECRET,
        { expiresIn: '2h' }
    );

    res.cookie('token', token, COOKIE_OPTS());
    return res.redirect(rutaInicioPorRol(rolInicial));
};

// POST /demo/rol -> Permite al "Usuario Demo" cambiar el rol de prueba manteniendo sus datos en sesión
export const cambiarRolDemo = (req, res) => {
    if (!req.usuario?.esDemo || !req.usuario?.demoSid) {
        return res.redirect('/');
    }
    const nuevoRol = cambiarRolSesionDemo(req.usuario.demoSid, req.body.rol);
    const token = jwt.sign(
        {
            id: req.usuario._id.toString(),
            username: 'usuario_demo',
            nombre: 'Usuario Demo',
            rol: nuevoRol,
            esDemo: true,
            demoSid: req.usuario.demoSid
        },
        process.env.JWT_SECRET,
        { expiresIn: '2h' }
    );
    res.cookie('token', token, COOKIE_OPTS());
    return res.redirect(rutaInicioPorRol(nuevoRol));
};

// POST /demo/reset -> Reinicia únicamente los datos de la sesión demo actual
export const reiniciarMiDemo = (req, res) => {
    if (req.usuario?.esDemo && req.usuario?.demoSid) {
        reiniciarSesionDemo(req.usuario.demoSid, req.usuario._id.toString());
    }
    const referer = req.get('referer') || '/';
    return res.redirect(referer);
};

// GET /qr-demo -> Pantalla con código QR escaneable por múltiples personas para entrar al Modo Demo
export const renderQrDemo = (req, res) => {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const hostActual = req.get('host') || `localhost:${process.env.PORT || 3000}`;
    const puerto = hostActual.includes(':') ? hostActual.split(':')[1] : (process.env.PORT || 3000);
    const ipsLan = detectarIpsRedLocal();

    // Si se accede desde localhost y hay IP de red local (Wi-Fi/LAN), sugerir la IP LAN para celulares
    const urlPorDefecto =
        (hostActual.startsWith('localhost') || hostActual.startsWith('127.0.0.1')) && ipsLan.length > 0
            ? `http://${ipsLan[0]}:${puerto}/demo`
            : `${proto}://${hostActual}/demo`;

    const urlDemo = (req.query.url || urlPorDefecto).trim();
    const svgQr = generarSvgQR(urlDemo);

    res.render('qrDemo', {
        titulo: 'Acceso QR · Modo Demo',
        urlDemo,
        svgQr,
        ipsLan,
        puerto,
        hostActual: `${proto}://${hostActual}/demo`
    });
};

// GET /qr-demo.svg -> Devuelve el SVG puro del código QR para cualquier URL indicada
export const servirSvgQrDemo = (req, res) => {
    const proto = req.headers['x-forwarded-proto'] || req.protocol || 'http';
    const hostActual = req.get('host') || `localhost:${process.env.PORT || 3000}`;
    const urlDemo = (req.query.url || `${proto}://${hostActual}/demo`).trim();
    const svg = generarSvgQR(urlDemo);
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(svg);
};

// Cerrar sesión (borra la cookie y, si era Modo Demo, destruye los datos temporales de esa sesión)
export const procesarLogout = (req, res) => {
    if (req.cookies?.token) {
        try {
            const payload = jwt.verify(req.cookies.token, process.env.JWT_SECRET);
            if (payload?.esDemo && payload?.demoSid) {
                destruirSesionDemo(payload.demoSid);
            }
        } catch {
            // Token expirado o inválido: solo limpiar cookie
        }
    }
    res.clearCookie('token');
    res.redirect('/login');
};
