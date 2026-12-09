/**
 * Exporta todas las imágenes del Google Doc "catalogo perfumes 2026" como .png
 * a la carpeta "inventario_perfumes" de Google Drive, nombrando cada archivo
 * con el texto que aparece justo encima de la imagen (p. ej. "9AM Dive.png").
 *
 * Compatible con ambos motores de Apps Script (V8 y el antiguo Rhino).
 *
 * Uso:
 *   1. script.google.com > Nuevo proyecto (o Extensiones > Apps Script en el doc).
 *   2. Borra TODO el contenido de Código.gs y pega este archivo completo.
 *   3. Guarda (Ctrl/Cmd + S) y ejecuta `exportarImagenes`.
 *   4. Opcional: ejecuta `instalarSincronizacion` una vez para repetirlo cada 15 min.
 */

var CFG_DOC_ID = '1LlAUgPOITWmaBANd160LENMUwcnjw6AfE_LHOq12K3U'; // catalogo perfumes 2026
var CFG_CARPETA = 'inventario_perfumes';
var CFG_SIN_NOMBRE = 'sin_nombre';

function exportarImagenes() {
  var doc = DocumentApp.openById(CFG_DOC_ID);
  var carpeta = obtenerOCrearCarpeta_(CFG_CARPETA);

  // 1. Recolectar {nombre, blob} recorriendo todas las pestañas del documento.
  var imagenes = [];
  var estado = { ultimoTexto: '' };
  var cuerpos = obtenerCuerpos_(doc);
  for (var c = 0; c < cuerpos.length; c++) {
    recorrer_(cuerpos[c], estado, imagenes);
  }

  // 2. Índice de archivos existentes para no duplicar en ejecuciones repetidas.
  var existentes = {};
  var it = carpeta.getFiles();
  while (it.hasNext()) {
    var f = it.next();
    existentes[f.getName()] = f;
  }

  // 3. Guardar como PNG; nombres repetidos reciben sufijo _2, _3...
  var usados = {};
  var creados = 0, actualizados = 0, sinCambios = 0;

  for (var i = 0; i < imagenes.length; i++) {
    var base = limpiarNombre_(imagenes[i].nombre || CFG_SIN_NOMBRE);
    usados[base] = (usados[base] || 0) + 1;
    var archivo = (usados[base] > 1 ? base + '_' + usados[base] : base) + '.png';

    var png = imagenes[i].blob.getAs('image/png').setName(archivo);
    var hash = md5_(png.getBytes());
    var previo = existentes[archivo];

    if (previo && previo.getDescription() === hash) {
      sinCambios++;
      continue;
    }
    if (previo) {
      previo.setTrashed(true);
      actualizados++;
    } else {
      creados++;
    }
    carpeta.createFile(png).setDescription(hash);
  }

  var resumen = 'Imágenes: ' + imagenes.length + ' | nuevas: ' + creados +
                ' | actualizadas: ' + actualizados + ' | sin cambios: ' + sinCambios;
  Logger.log(resumen);
  Logger.log('Carpeta: ' + carpeta.getUrl());
  return resumen;
}

/** Crea un disparador que ejecuta la exportación cada 15 minutos. */
function instalarSincronizacion() {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'exportarImagenes') {
      ScriptApp.deleteTrigger(triggers[i]);
    }
  }
  ScriptApp.newTrigger('exportarImagenes').timeBased().everyMinutes(15).create();
}

// ---------------------------------------------------------------------------

/** Devuelve el cuerpo de cada pestaña (o solo el principal si no hay API de pestañas). */
function obtenerCuerpos_(doc) {
  if (typeof doc.getTabs !== 'function') return [doc.getBody()];
  var cuerpos = [];
  var pendientes = doc.getTabs();
  while (pendientes.length) {
    var tab = pendientes.shift();
    cuerpos.push(tab.asDocumentTab().getBody());
    pendientes = pendientes.concat(tab.getChildTabs());
  }
  return cuerpos;
}

function recorrer_(elemento, estado, salida) {
  var T = DocumentApp.ElementType;
  var tipo = elemento.getType();

  if (tipo === T.TEXT) {
    var texto = elemento.asText().getText().replace(/^\s+|\s+$/g, '');
    if (texto) estado.ultimoTexto = texto;
    return;
  }

  if (tipo === T.INLINE_IMAGE) {
    salida.push({ nombre: estado.ultimoTexto, blob: elemento.asInlineImage().getBlob() });
    return;
  }

  var contenedor = comoContenedor_(elemento);
  if (!contenedor) return;

  for (var i = 0; i < contenedor.getNumChildren(); i++) {
    recorrer_(contenedor.getChild(i), estado, salida);
  }

  // Imágenes "flotantes" (ajuste de texto distinto a "en línea").
  if (tipo === T.PARAGRAPH || tipo === T.LIST_ITEM) {
    var flotantes = contenedor.getPositionedImages();
    for (var j = 0; j < flotantes.length; j++) {
      salida.push({ nombre: estado.ultimoTexto, blob: flotantes[j].getBlob() });
    }
  }
}

function comoContenedor_(el) {
  var T = DocumentApp.ElementType;
  var tipo = el.getType();
  if (tipo === T.BODY_SECTION) return el;
  if (tipo === T.PARAGRAPH) return el.asParagraph();
  if (tipo === T.LIST_ITEM) return el.asListItem();
  if (tipo === T.TABLE) return el.asTable();
  if (tipo === T.TABLE_ROW) return el.asTableRow();
  if (tipo === T.TABLE_CELL) return el.asTableCell();
  return null;
}

function obtenerOCrearCarpeta_(nombre) {
  var it = DriveApp.getFoldersByName(nombre);
  return it.hasNext() ? it.next() : DriveApp.createFolder(nombre);
}

function limpiarNombre_(s) {
  var limpio = s.replace(/[\\\/:*?"<>|#%\n\r\t]+/g, ' ')
                .replace(/\s+/g, ' ')
                .replace(/^\s+|\s+$/g, '')
                .substring(0, 120);
  return limpio || CFG_SIN_NOMBRE;
}

function md5_(bytes) {
  var digest = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes);
  var hex = '';
  for (var i = 0; i < digest.length; i++) {
    hex += ('0' + (digest[i] & 0xff).toString(16)).slice(-2);
  }
  return hex;
}
