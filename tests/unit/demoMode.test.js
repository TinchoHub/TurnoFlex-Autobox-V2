import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import Cliente from '../../models/Cliente.js';
import Vehiculo from '../../models/Vehiculo.js';
import Turno from '../../models/Turno.js';
import Pack from '../../models/Pack.js';
import {
    ejecutarEnContextoDemo,
    obtenerSesionDemo,
    destruirSesionDemo,
    cambiarRolSesionDemo
} from '../../services/demoSessionStore.js';
import { generarSvgQR, generarMatrizQR } from '../../services/qrGenerator.js';

describe('Modo Demo Multi-Usuario (en memoria) y Generador de Código QR', () => {
    it('generarSvgQR genera un código QR válido en formato SVG para la ruta /demo', () => {
        const url = 'http://192.168.1.50:3000/demo';
        const matriz = generarMatrizQR(url);
        assert.ok(matriz.size >= 25);
        const svg = generarSvgQR(url);
        assert.ok(svg.startsWith('<svg'));
        assert.ok(svg.includes('<path d="M'));
    });

    it('aísla los datos entre múltiples usuarios Demo simultáneos sin tocar MongoDB', async () => {
        const sidA = 'test-demo-visitante-A';
        const sidB = 'test-demo-visitante-B';

        // Visitante A crea un cliente, un vehículo y un pack en su sesión Demo
        await ejecutarEnContextoDemo({ esDemo: true, demoSid: sidA }, async () => {
            const clientesIniciales = await Cliente.countDocuments({ activo: true });
            assert.equal(clientesIniciales, 4);

            const nuevoCliente = await Cliente.create({
                nombre: 'Carlos',
                apellido: 'DemoTest',
                telefono: '11-9999-8888',
                email: 'carlos.demo@test.com',
                tipo: 'flota',
                empresa: 'Flota Temporal Demo'
            });

            const nuevoVehiculo = await Vehiculo.create({
                clienteId: nuevoCliente._id,
                patente: 'DM999QR',
                marca: 'Ford',
                modelo: 'Ranger',
                anio: 2024
            });

            const nuevoPack = await Pack.create({
                clienteId: nuevoCliente._id,
                nombre: 'Pack Flota 10 Demo',
                creditosTotales: 10,
                fechaInicio: '2026-09-01',
                fechaFin: '2027-09-01',
                montoPagado: 520000
            });

            const totalTrasAltaA = await Cliente.countDocuments({ activo: true });
            assert.equal(totalTrasAltaA, 5);

            const vehPopulado = await Vehiculo.findById(nuevoVehiculo._id).populate('clienteId');
            assert.equal(vehPopulado.clienteId.email, 'carlos.demo@test.com');

            const packPopulado = await Pack.findById(nuevoPack._id).populate('clienteId');
            assert.equal(packPopulado.clienteId.empresa, 'Flota Temporal Demo');
        });

        // Visitante B entra en simultáneo con el mismo QR y NO ve los datos temporales de Visitante A
        await ejecutarEnContextoDemo({ esDemo: true, demoSid: sidB }, async () => {
            const clientesEnB = await Cliente.countDocuments({ activo: true });
            assert.equal(clientesEnB, 4);
            const existeCarlosEnB = await Cliente.findOne({ email: 'carlos.demo@test.com' });
            assert.equal(existeCarlosEnB, null);
        });

        // Al salir de la sesión Demo, los datos temporales de Visitante A se destruyen por completo
        destruirSesionDemo(sidA);
        destruirSesionDemo(sidB);

        await ejecutarEnContextoDemo({ esDemo: true, demoSid: sidA }, async () => {
            const clientesTrasSalir = await Cliente.countDocuments({ activo: true });
            assert.equal(clientesTrasSalir, 4);
        });

        destruirSesionDemo(sidA);
    });

    it('permite al Usuario Demo cambiar de rol de vista dentro de su sesión temporal', () => {
        const sid = 'test-demo-rol';
        obtenerSesionDemo(sid);
        const nuevoRol = cambiarRolSesionDemo(sid, 'mecanico');
        assert.equal(nuevoRol, 'mecanico');
        assert.equal(obtenerSesionDemo(sid).rolVista, 'mecanico');
        destruirSesionDemo(sid);
    });
});
