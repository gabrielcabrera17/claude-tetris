---
name: clima
description: Obtiene el clima actual y el pronóstico de la ubicación local del usuario (o de una ciudad indicada). Úsala cuando el usuario pida el clima, la temperatura, si va a llover o el pronóstico.
argument-hint: "[ciudad opcional]"
allowed-tools: Bash(curl *)
---

# Clima local

Consulta el clima con wttr.in. No requiere API key.

## Pasos

1. Si el usuario dio una ciudad en `$ARGUMENTS`, úsala. Si no, deja la ubicación vacía: wttr.in la detecta por IP.
2. Ejecuta (reemplaza espacios de la ciudad por `+`):

   ```bash
   curl -s "wttr.in/<ciudad>?format=j1&lang=es"
   ```

   Sin ciudad: `curl -s "wttr.in/?format=j1&lang=es"`

3. Del JSON, extrae:
   - `nearest_area[0]`: `areaName`, `country` (ubicación detectada).
   - `current_condition[0]`: `temp_C`, `FeelsLikeC`, `humidity`, `windspeedKmph`, `winddir16Point`, `lang_es[0].value` (descripción), `precipMM`.
   - `weather[0..2]`: `date`, `mintempC`, `maxtempC`, y `hourly[*].chanceofrain` (máximo del día).

4. Responde en español, breve, con este formato:

   ```
   📍 <ciudad>, <país>
   Ahora: <temp>°C (sensación <feels>°C), <descripción>
   Humedad: <h>% · Viento: <v> km/h <dir>
   Hoy: <min>°C – <max>°C, lluvia <p>%
   Mañana: <min>°C – <max>°C, lluvia <p>%
   Pasado mañana: <min>°C – <max>°C, lluvia <p>%
   ```

## Notas

- Si `curl` falla o devuelve algo que no es JSON, informa el error y sugiere reintentar o indicar la ciudad.
- La detección por IP puede ser imprecisa (ubicación del proveedor de internet). Menciónalo si la ciudad parece incorrecta y ofrece consultar otra.
- Solo se envía la ciudad (o la IP implícita de la petición) a wttr.in. No incluyas otros datos del usuario.
