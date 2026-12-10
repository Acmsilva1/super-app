/** Monta a classe SuperApp: núcleo + métodos por área. */
import { SuperApp } from './core.js';
import { adminMethods } from './admin.js';
import { appsMethods } from './apps.js';
import { dialogMethods } from './dialogs.js';
import { financeiroMethods } from './financeiro.js';
import { windowMethods } from './windows.js';
import { fluxogramaMethods } from './fluxograma.js';
import { listaComprasMethods } from './listaCompras.js';
import { datetimeMethods } from './datetime.js';
import { notificationMethods } from './notifications.js';

Object.assign(
  SuperApp.prototype,
  adminMethods,
  appsMethods,
  dialogMethods,
  financeiroMethods,
  windowMethods,
  fluxogramaMethods,
  listaComprasMethods,
  datetimeMethods,
  notificationMethods,
);

export { SuperApp };
