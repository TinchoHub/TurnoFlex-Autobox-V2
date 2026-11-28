# TurnoFlex · AutoBox V2 — Gestión integral de turnos y operación para talleres mecánicos

<p align="left">
  <a href="https://turnoflex-autobox-v2.vercel.app/demo" target="_blank">
    <img src="https://img.shields.io/badge/%E2%96%B6%20Probar%20Demo%20en%20Vivo-Sin%20Login%20(Modo%20Demo)-ff6b18?style=for-the-badge&logoColor=white" alt="Probar Demo en Vivo" />
  </a>
  <a href="https://turnoflex-autobox-v2.vercel.app/qr-demo" target="_blank">
    <img src="https://img.shields.io/badge/%F0%9F%93%B1%20C%C3%B3digo%20QR-Acceso%20Multi--Usuario-0e1b28?style=for-the-badge&borderColor=ff6b18" alt="Código QR Demo" />
  </a>
  <a href="https://turnoflex-autobox-v2.vercel.app/presentacion.html" target="_blank">
    <img src="https://img.shields.io/badge/%E2%9C%A8%20Recorrido%20Guiado-Presentaci%C3%B3n%20Interactiva-1e293b?style=for-the-badge" alt="Recorrido Guiado" />
  </a>
</p>

> 🚀 **Acceso directo sin credenciales:** [**Probar la aplicación en Modo Demo ↗**](https://turnoflex-autobox-v2.vercel.app/demo) *(inicia sesión automáticamente como **Usuario Demo** en una sesión temporal aislada, sin modificar la base de datos).*

[![Vista previa de TurnoFlex · AutoBox V2](docs/img/preview-app.svg)](https://turnoflex-autobox-v2.vercel.app/demo)

Aplicación web para administrar **clientes (particulares y flotas), vehículos, turnos inteligentes, packs prepagos (Pack Flota 10), recepción, operación en taller, coordinación, liquidaciones de mecánicos y auditoría** de una red de talleres mecánicos multisucursal (**AutoBox Norte, Oeste y CABA**). Incluye **Asesor Técnico con IA (Gemini)** en tiempo real y **Modo Demo Multi-Usuario por Código QR** con sesiones aisladas en memoria.

## Qué incluye

- **Gestión de clientes (particulares y flotas corporativas), vehículos y turnos**, con validaciones de integridad referencial.
- **Motor determinístico de disponibilidad:** calcula bloques libres cada 30 minutos cruzando sucursal, especialidad técnica del mecánico, horario laboral, requerimiento de **elevador hidráulico** en el box y ausencia de solapamientos (respaldado además por un índice único parcial en MongoDB).
- **Política de cancelación de 24 horas y No-show:** cancelar con menos de 24 h de anticipación (o ausentarse) retiene automáticamente la seña o consume el crédito del pack; cancelar con más de 24 h libera el horario sin penalidad y reintegra el crédito.
- **Packs Flota 10 y congelamientos:** paquetes prepagos de 10 servicios con control de saldo y vigencia, solicitud de pausa temporal y **bloqueo automático al alcanzar el 80% de consumo** (8 o más créditos utilizados).
- **Flujo operativo completo por sucursal:**
  - **Recepción (`/recepcion`):** Check-in de ingreso a box (`Confirmado → En atención`) y marcación de `No-show`.
  - **Taller (`/taller`):** bandeja exclusiva para mecánicos con cierre de órdenes y solicitud de excepciones/desvíos horarios.
  - **Coordinación (`/coordinacion`):** aprobación o rechazo de congelamientos de packs (con extensión automática de vencimiento) y excepciones de taller.
  - **Liquidaciones (`/liquidaciones`):** cálculo automático del **35% de comisión** sobre servicios completados por cada mecánico.
  - **Dashboard (`/dashboard`) y Auditoría (`/auditoria`):** KPIs operativos, tasa de ausentismo, recaudación protegida por rol, motor de alertas automáticas y bitácora inmutable.
- **Autenticación con JWT** en cookie `httpOnly` y **control de acceso basado en 7 roles (RBAC):** `admin`, `gerencia`, `coordinador`, `recepcion`, `mecanico`, `cliente` y `operador`, con redirección inteligente al iniciar sesión.
- **Modo Demo Multi-Usuario por Código QR (`/demo` y `/qr-demo`):** permite que varias personas escaneen un código QR e ingresen simultáneamente como **"Usuario Demo"** sin pasar por el login. Cada visitante opera en su propia sesión temporal en memoria (`AsyncLocalStorage`) sin guardar ni modificar datos en MongoDB, limpiándose automáticamente al salir.
- **Notificaciones en tiempo real** (`socket.io`) y **Asesor técnico con IA** (Google Gemini).
- **Centro de Ayuda FAQ (`/ayuda`), Manual en Word y Presentación Interactiva en HTML.**
- **Pruebas automatizadas** unitarias y de integración (`node:test`).

## Tecnologías

- **Node.js** y **Express 5** (módulos ES), con arquitectura **MVC**.
- **MongoDB** y **Mongoose 9** (local o Atlas) + almacén en memoria con `AsyncLocalStorage` para sesiones Demo.
- **Pug** para las vistas renderizadas en el servidor.
- **jsonwebtoken, cookie-parser y bcryptjs** para la autenticación y control de sesiones.
- **socket.io** para eventos y chat de IA en tiempo real.
- **@google/generative-ai (Gemini)** para el asesor técnico inteligente.
- **dotenv** para variables de entorno y **nodemon** en desarrollo.

## Decisiones técnicas

- **JWT en cookie `httpOnly` en lugar de `express-session`.** Las sesiones tradicionales dependen del estado del servidor; el token firmado facilita el despliegue serverless y permite transportar el rol e identificador de sesión. La cookie usa `httpOnly` (protege de XSS), `sameSite: 'lax'` (mitiga CSRF) y `secure` en producción. Las contraseñas se almacenan encriptadas con bcrypt.
- **Un único punto de verificación + aislamiento transparente de Modo Demo.** `app.js` valida el token en cada solicitud y carga `req.usuario` y `res.locals.permisos`. Si el token corresponde a una sesión Demo (`esDemo: true`), envuelve la petición en un contexto `AsyncLocalStorage` (`demoSessionStore.js`) y los modelos Mongoose redirigen sus operaciones a la memoria de esa sesión sin tocar MongoDB Atlas.
- **Borrado lógico** (campo `activo`) en las entidades principales, incluidos los usuarios, para conservar la trazabilidad histórica. Nunca se puede dejar el sistema sin un administrador activo.
- **Errores centralizados.** `errorHandler.js` devuelve JSON en las rutas `/api` y una vista amigable en las rutas web. En producción no expone el detalle interno de los errores 500.

## Estructura del proyecto

```text
├── app.js                                            # Servidor, middlewares globales, Modo Demo, rutas y WebSockets
├── config/db.js                                      # Conexión reutilizable con MongoDB Atlas / local
├── controllers/                                      # Clientes, vehículos, turnos, turnoflex, usuarios, auth, vistas, IA
├── middlewares/                                      # authMiddleware.js (RBAC 7 roles), errorHandler.js
├── models/                                           # Cliente, Vehiculo, Turno, Pack, Congelamiento, Excepcion, Auditoria, Alerta, Usuario
├── routes/                                           # Rutas API (/api/...) y rutas web (vistas.js, usuarioRoutes.js)
├── services/                                         # turnoflexEngine.js, demoSessionStore.js, qrGenerator.js, geminiService.js
├── prompts/asesor.js                                 # Instrucciones del asesor técnico con IA
├── scripts/seed.js                                   # Carga usuarios por rol y semilla completa TurnoFlex · AutoBox
├── views/  public/                                   # Plantillas Pug, CSS AutoBox, JS cliente, imágenes y presentación HTML
├── docs/                                             # Diagramas UML/MER (diagramas.md) y captura de vista previa
├── Manual_de_Usuario_TurnoFlex_AutoBox.docx          # Manual de usuario completo en formato Word
├── Presentacion_Interactiva_TurnoFlex_AutoBox.html   # Recorrido interactivo animado de 10 escenas
└── .env.example                                      # Plantilla de variables de entorno
```

## Instalación y ejecución

Requisitos: Node.js (v20 o superior) y una base MongoDB (local o Atlas).

```bash
git clone https://github.com/TinchoHub/TurnoFlex-AutoBox-V2.git
cd TurnoFlex-AutoBox-V2
npm install
cp .env.example .env     # completar los valores
npm run seed             # crea el administrador, los perfiles por rol y la semilla TurnoFlex
npm run dev              # desarrollo (o npm start)
```

Abrir `http://localhost:3000`:
- **Modo normal (MongoDB Atlas):** iniciar sesión en `/login` con cualquiera de los perfiles creados por el seed (`admin`, `gerencia`, `coordinador`, `recepcion`, `mecanico`, `cliente`, `operador`).
- **Modo Demo sin login (QR / Sesión temporal):** ingresar a `http://localhost:3000/demo` o proyectar el código QR desde `http://localhost:3000/qr-demo` para que múltiples personas prueben el sistema como **"Usuario Demo"** sin escribir en MongoDB.

### Variables de entorno

| Variable | Uso |
| --- | --- |
| `MONGODB_URI` | Conexión a MongoDB (local o Atlas) |
| `JWT_SECRET` | Clave para firmar los tokens JWT |
| `GEMINI_API_KEY` | Clave de la API de Gemini (asesor con IA) |
| `GEMINI_MODEL` | Opcional: nombre del modelo de Gemini (ej. `gemini-2.5-flash`) |
| `PORT`, `NODE_ENV` | Puerto y entorno (`production` activa cookies `secure`) |
| `SEED_ADMIN_USER`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_NAME` | Datos del administrador inicial y clave base para `npm run seed` |

## Roles y control de acceso (RBAC)

| Módulo / Vista | Admin | Gerencia | Coordinador | Recepción | Mecánico | Cliente | Operador |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| Vista inicial al iniciar sesión | `/` | `/dashboard` | `/coordinacion` | `/recepcion` | `/taller` | `/` | `/` |
| Clientes (`/clientes`) | Sí | Sí | Sí | Sí | No | Consulta | Sí |
| Vehículos (`/vehiculos`) | Sí | Sí | Sí | Sí | No | Sí | Sí |
| Turnos (`/turnos`) | Sí | Sí | Sí | Sí | Estado/Detalle | Sí | Sí |
| Packs Flota 10 (`/packs`) | Sí | Sí | Sí | No | No | Sí | No |
| Recepción (`/recepcion`) | Sí | Sí | Sí | Sí | No | No | Sí |
| Taller (`/taller`) | Sí | No | Sí | No | Sí | No | Sí |
| Coordinación (`/coordinacion`) | Sí | Sí | Sí | No | No | No | No |
| Liquidaciones (`/liquidaciones`) | Sí | Sí | Sí | No | No | No | No |
| Dashboard KPIs (`/dashboard`) | Sí (`$`) | Sí (`$`) | Sí (`$`) | Sí (sin `$`) | No | No | No |
| Auditoría y Alertas (`/auditoria`) | Sí | Sí | Sí | No | No | No | No |
| Gestión de Usuarios (`/usuarios`) | Sí | No | No | No | No | No | No |
| Asesor IA y Ayuda FAQ (`/ayuda`) | Sí | Sí | Sí | Sí | Sí | Sí | Sí |

## API REST

Todos los endpoints de `/api/*` requieren sesión válida (responden `401` sin token o `403` si el rol no tiene permiso).

| Método | Clientes | Vehículos | Turnos | TurnoFlex Operaciones |
| --- | --- | --- | --- | --- |
| GET | `/api/clientes` | `/api/vehiculos` | `/api/turnos` y `/api/turnos/disponibilidad` | `/api/turnoflex/catalogos`, `/packs`, `/excepciones`, `/liquidaciones`, `/dashboard`, `/auditoria` |
| GET por ID | `/api/clientes/:id` | `/api/vehiculos/:id` | `/api/turnos/:id` | — |
| POST | `/api/clientes` | `/api/vehiculos` | `/api/turnos` | `/api/turnoflex/packs`, `/packs/:id/congelar`, `/excepciones`, `/alertas/generar`, `/demo/reset` |
| PUT / PATCH | `/api/clientes/:id` | `/api/vehiculos/:id` | `/api/turnos/:id` y `PATCH /api/turnos/:id/estado` | `PATCH /api/turnoflex/congelamientos/:id`, `PATCH /api/turnoflex/excepciones/:id` |
| DELETE (baja lógica) | `/api/clientes/:id` | `/api/vehiculos/:id` | `/api/turnos/:id` (aplica regla 24 h) | — |

Además: `POST /api/ia/consultar` (asesor técnico). Al crear, actualizar estado o cancelar un turno, el servidor emite por WebSocket los eventos `turno:creado`, `turno:estado` y `turno:cancelado`.

## Pruebas automatizadas

Se usa el ejecutor nativo de Node (`node:test`), sin dependencias adicionales:

```bash
npm test
```

- **Unitarias** (`tests/unit/`):
  - `authMiddleware.test.js`: autenticación (401, redirección, 403 por rol, matriz RBAC y ruta de inicio por rol).
  - `turnoflexEngine.test.js`: catálogos, detección de solapamientos, motor de disponibilidad con elevador hidráulico, regla de cancelación tardía de 24 h, Packs Flota 10, liquidaciones del 35% y KPIs del Dashboard.
  - `demoMode.test.js`: generador de código QR en SVG y aislamiento en memoria entre múltiples sesiones de Usuario Demo simultáneas sin tocar MongoDB.
  - `errorHandler.test.js`: formateo de `CastError`, claves duplicadas (`11000`) y `ValidationError`.
- **Integración** (`tests/integration/`): recorren la API real contra MongoDB (`MONGODB_URI_TEST`). Cubren login, control de acceso por rol, el flujo cliente → vehículo → turno, horario ocupado (`409`), reservas simultáneas, integridad referencial y cancelación.

```bash
MONGODB_URI_TEST=mongodb://127.0.0.1:27017/autobox_test npm test      # Linux / macOS
$env:MONGODB_URI_TEST="mongodb://127.0.0.1:27017/autobox_test"; npm test   # PowerShell
```

## Despliegue (MongoDB Atlas + Vercel)

La aplicación en producción corre en **Vercel** y la base de datos en **MongoDB Atlas**.

**Atlas**

1. Crear un cluster gratuito (M0) y un usuario de base de datos con contraseña propia.
2. En *Network Access* habilitar `0.0.0.0/0`, porque las funciones de Vercel no tienen IP fija.
3. `MONGODB_URI` usa la cadena `mongodb+srv://...` con el nombre de la base (`/autobox`) antes del `?`.

**Vercel**

1. *Add New → Project* e importar el repositorio.
2. En *Settings → Environment Variables* cargar `MONGODB_URI`, `JWT_SECRET` y `GEMINI_API_KEY` (Vercel ya define `NODE_ENV=production`).
3. Cada push a la rama principal genera un nuevo despliegue.
4. La semilla inicial y los usuarios por rol se crean ejecutando `npm run seed` con `MONGODB_URI` apuntando a Atlas.

## Documentación y Recursos

- **Diagramas de arquitectura y secuencias:** [`docs/diagramas.md`](docs/diagramas.md).
- **Manual de Usuario en Word:** [`Manual_de_Usuario_TurnoFlex_AutoBox.docx`](Manual_de_Usuario_TurnoFlex_AutoBox.docx) (también descargable desde `/ayuda/manual`).
- **Presentación Interactiva Animada:** [`Presentacion_Interactiva_TurnoFlex_AutoBox.html`](Presentacion_Interactiva_TurnoFlex_AutoBox.html) (accesible en `/presentacion`).

## Contexto

Proyecto desarrollado en equipo durante la Tecnicatura en Desarrollo de Software (materia Desarrollo de Sistemas Web, Back End) y evolucionado con motor de disponibilidad multisucursal, Packs Flota 10, operación de taller, liquidaciones, auditoría, RBAC de 7 perfiles, Modo Demo por QR, tiempo real e IA.

## Documentación consultada

[Node.js](https://nodejs.org/docs/latest/api/) · [Express](https://expressjs.com/) · [MongoDB](https://www.mongodb.com/docs/) · [Mongoose](https://mongoosejs.com/docs/) · [Pug](https://pugjs.org/) · [MDN Web Docs](https://developer.mozilla.org/es/docs/Web/HTTP)
