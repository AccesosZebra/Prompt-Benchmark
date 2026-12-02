# Sprint 20 · LeadZ como tercer CRM

## Contexto

Hoy cada cliente tiene `crm` = `kommo` | `ghl` (`lib/crm.ts`, migración 031) y el CRM decide qué plantilla de n8n se duplica.
LeadZ es el CRM propio de Zebra: el agente vive dentro de LeadZ, **sin n8n**. Prompt Studio solo le manda el system prompt
por su API (`https://hooks.zebraos.mx/v1/prompt-studio`; el contrato vive en la carpeta `prompt-studio-integration` del repo de LeadZ).

Decisiones tomadas antes de empezar:
- Promover una versión vieja (ej. v5) se manda a LeadZ como **versión nueva** con ese texto (nunca `version_vieja`).
- Replay e historial de conversaciones **no existen** para clientes LeadZ por ahora.
- La llave de LeadZ es un **ajuste cifrado** como las conexiones n8n (`lib/crypto.ts` `encrypt`/`decrypt`).
- La vista de diferencias por `editado_en_crm` queda para después; ahora solo se muestra el aviso.

## Decisiones de diseño

- **`prompt_id`** = el `id` (uuid) del cliente. Cumple `^[A-Za-z0-9][A-Za-z0-9_.:-]{0,99}$` y es estable.
- **`version`**: nuestro `version_number` es texto `vX.Y` y promover no lo cambia, así que no sirve. Usamos un contador
  propio por cliente, `clients.leadz_prompt_version int default 0`. Cada sincronización manda `contador + 1` y solo lo
  guarda si LeadZ contesta 200. Así:
  - promover la v5 después de la v7 llega como versión nueva (cumple la decisión 1 sin crear filas en `versions`);
  - un reintento tras timeout reusa el mismo número y LeadZ contesta `sin_cambios` (idempotente);
  - si aun así llega `version_vieja` / `version_en_uso`, se toma `error.version_actual + 1` y se reintenta **una** vez.
- **Contenido**: se manda `version.content` tal cual, igual que hoy a n8n (`lib/n8n/sync.ts:225`). Sin bloque «Agregado automáticamente».
- **Reintentos**: `429`, `502` y red/timeout (30 s) se reintentan una vez a los 2 s dentro de la petición; si falla queda
  `error` con botón «Reintentar». `shortcut:` la escalera 10 s / 60 s / 5 min / 30 min de la doc necesita cola de jobs; subirla si hay fallos reales.
- **Auditoría**: tabla nueva `leadz_sync_events`, no `n8n_sync_events` (su `binding_id`, `rollback`, `previous_content` son de n8n).

---

## Tickets (uno a la vez, un commit cada uno)

Estado: L1 a L6 completos. Falta la verificación punta a punta.

### L1 · Base de datos y tipo CRM
- `supabase/migrations/034_leadz.sql` (estilo de 031/026: header, `if not exists`, RLS `authenticated_all`, trigger `set_updated_at()`, «Verifica con»):
  - `clients_crm_check` → `('kommo','ghl','leadz')`.
  - `clients.leadz_instance_id text null`, `clients.leadz_prompt_version int not null default 0`.
  - `leadz_settings` singleton (patrón `google_chat_settings`): `id bool pk default true check(id)`, `base_url text not null default 'https://hooks.zebraos.mx/v1/prompt-studio'`, `api_key_encrypted text null`, `updated_at`.
  - `leadz_sync_events`: `id, client_id, version_id, leadz_version int, status ('success','error'), resultado text, codigo text, mensaje text, aviso text, created_at`.
- `lib/crm.ts`: `CRM_IDS` y `CRMS` agregan `leadz` / «LeadZ».
- Lo que rompe el tipo: `lib/chats-table-name.ts:86` `LEAD_ID_COLUMN` (cambiar a `Partial`/excluir leadz); `lib/provisioning.ts:321` `templateIdFor` ya no cae en Kommo para leadz; `provisionClient` no hace nada de n8n/chats para leadz.
- `lib/db/clients.ts` y `lib/schemas/clients.ts`: leer/escribir `leadz_instance_id`.
- Correr `npx tsc --noEmit`. La migración se aplicó en Supabase (`prompt_studio`).

### L2 · Ajustes: conexión LeadZ cifrada
- `lib/leadz/client.ts` (solo servidor): `listInstancias`, `getPrompt`, `putPrompt`, `deleteVinculo`. `Authorization: Bearer`, timeout 30 s, normaliza errores a `{ status, codigo, mensaje, version_actual? }`.
- `lib/db/leadz-settings.ts`: `getLeadzSettings()` (enmascarada con `maskFromEncrypted` de `lib/db/n8n-connections.ts`), `updateLeadzSettings()`, `getLeadzCreds()` (descifra).
- `app/api/integrations/leadz/route.ts` GET/PATCH, `.../test/route.ts` (llama `GET /instancias`, devuelve cuántas instancias ve).
- `components/settings/LeadzCard.tsx` en `app/settings/page.tsx` junto a «Conexiones n8n»: URL, llave (solo se reescribe si se manda nueva), «Probar conexión».
- Test: `lib/leadz/client.test.ts` con `fetch` simulado (200, 401, 409 con `version_actual`, timeout).

### L3 · Cliente LeadZ e instancia
- `components/library/NewClientModal.tsx`: elegir CRM LeadZ aunque no tenga plantilla (hoy `ProvisionFields.tsx:81` filtra por plantilla). Con LeadZ no se piden host n8n, tabla chats ni duplicado.
- `app/api/integrations/leadz/instancias/route.ts`: proxy de `GET /instancias` con caché de 1 min en memoria.
- `components/library/LeadzInstanceCard.tsx` en `app/library/[id]/page.tsx`: selector (nombre visible, slug guardado; `sin_respuesta` deshabilitadas; «vinculada a vN»). Cambiar o quitar la instancia hace `DELETE /vinculo` a la anterior y reinicia `leadz_prompt_version` a 0.
- Para `crm === 'leadz'` ocultar: `ClientN8nConnection`, `OwnN8nHandoff`, `N8nDeploymentCard`, `N8nSyncHistory`, `ConversationHistory`, botón «Sincronizar con n8n» (`page.tsx:943`), badge de host n8n y su `toggleN8nHost`.
- `app/lab/replay/[clientId]/page.tsx`: aviso «Replay no está disponible para clientes LeadZ» en vez de cargar. (El picker de `NewCaseModal` ya los excluye por no tener `chats_table`.)

### L4 · Sincronizar al promover
- **Cambio sobre el plan original:** el envío no lo dispara la UI con un POST aparte, lo hace el servidor dentro de
  `app/api/versions/[id]/promote/route.ts`, después de guardar la promoción. Así la Biblioteca y el Editor publican igual
  y ninguna promoción queda sin mandar. `leadz-sync` queda para «Reintentar» y el historial. La regla pura de reintento
  vive en `lib/leadz/next-step.ts` (con su test).
- `lib/leadz/sync.ts` `syncVersionToLeadz(client, version)`: contador +1, PUT, reintento único, manejo de `version_vieja`/`version_en_uso`, guarda contador en éxito, registra en `leadz_sync_events`. La lógica de número de versión como función pura con test `lib/leadz/sync.test.ts`.
- `app/api/clients/[id]/leadz-sync/route.ts` POST `{ version_id }` y GET (últimos eventos).
- `promoteVersion()` (`app/library/[id]/page.tsx`) y `promoteFromEditor()` (`components/sessions/SessionChat.tsx`) leen `leadz` de la respuesta de promover y lo muestran en el toast (`lib/leadz/messages.ts`). La promoción no se deshace si LeadZ falla.
- Sin instancia elegida: toast «Elige la instancia de LeadZ para sincronizar».

### L5 · Estado en la tarjeta
- `LeadzInstanceCard` muestra la última sincronización (versión de Studio → LeadZ vN, fecha), el error con `mensaje` y «Reintentar» (re-POST de la versión en producción).
- Aviso `editado_en_crm`: del `aviso` del PUT y de `GET /instancias/{id}/prompt` al abrir la tarjeta: «Alguien editó el prompt en LeadZ; la próxima publicación lo reemplaza». Si `vinculado: false`, decirlo.
- Mensajes por código según la tabla de `CONECTAR-PROMPT-STUDIO.md` (`instancia_sin_agente`, `instancia_inexistente`, `401`, `503`).

### L6 · Documentación
- `docs/SPRINT-20-leadz-plan.md` (este plan), `docs/SPEC.md` (sección LeadZ), `docs/ARCHITECTURE.md` (cliente HTTP, llave cifrada, tabla de eventos), `docs/ROADMAP.md`, sprint activo en `CLAUDE.md`.

---

## Verificación

- Por ticket: `npx tsc --noEmit`, `npm run lint`, y los tests nuevos con `node --test --experimental-strip-types lib/leadz/*.test.ts`.
- Punta a punta (después de L5) contra una instancia de prueba con agente encendido, siguiendo el checklist de `CONECTAR-PROMPT-STUDIO.md` §6:
  Probar conexión → crear cliente LeadZ → elegir instancia → promover v1 (`actualizado`) → promover de nuevo (nueva versión LeadZ) →
  editar a mano en la consola LeadZ y ver el aviso → promover y ver que se reemplaza → quitar instancia (`desvinculado`) →
  mandar un WhatsApp y confirmar que el agente usa el prompt nuevo.
- Regresión: un cliente Kommo y uno GHL siguen aprovisionando y sincronizando con n8n igual que antes.
