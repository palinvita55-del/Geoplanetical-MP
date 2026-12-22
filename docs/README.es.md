# Geoplanetical MULTIPLAYER

[Русский](../README.md) · [English](README.en.md) · [简体中文](README.zh-CN.md) · [Deutsch](README.de.md) · [Français](README.fr.md) · **Español**

**[Descargar para Windows x64](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-Coop-1.0.0-rc.10-win64.zip)** · [Página de la versión](https://github.com/palinvita55-del/Geoplanetical-MP/releases/tag/v1.0.0-rc.10) · [Descargar las 9 capturas](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-MULTIPLAYER-1.0.0-rc.10-screenshots.zip)

Gobierna un país con tus amigos, dirige tu propio Estado o sigue la campaña desde el globo terráqueo. En un mismo país podéis compartir el control del partido gobernante o elegir partidos distintos y negociar en canales privados.

| Versión del mod | Versión del juego | Plazas | Conexión |
| --- | --- | --- | --- |
| **1.0.0-rc.10** · versión preliminar | Geoplanetical **1.2.8** · compilación de Steam 27533061 | 2–8, incluidos el anfitrión y los espectadores | LAN, Radmin VPN |

[Instalación](#instalación) · [Idioma](#idioma-de-la-interfaz-y-la-consola) · [Actualización](#actualización) · [Primera partida](#primera-partida) · [Funciones](#funciones) · [Partidas guardadas](#partidas-guardadas) · [Ayuda](#ayuda)

![Dos jugadores han elegido Rusia. Uno controla el gobierno y el otro el Partido Comunista](screenshots/coop.png)

*Un país, dos partidos. Para compartir un partido, elegid los mismos valores en **Country** y **Role and party**.*

*Esta guía usa los nombres de los botones en inglés. Las capturas muestran la interfaz rusa de rc.7. Desde rc.9, el calendario siempre se sincroniza con el jugador más lento y ya no hay un interruptor para activar esta opción.*

## Novedades de rc.10

- El anfitrión envía los datos de cada día en cuanto termina el cálculo. Cada cliente confirma el día tras aplicar los datos, incluso mientras recibe una copia personal.
- Las capas climáticas conservan toda su precisión. El anfitrión guarda el estado anterior del mapa para cada conexión, omite los campos sin cambios y envía solo las filas modificadas cuando es posible.
- El mod divide los mensajes grandes en bloques de 16 KiB y ajusta el volumen de datos en tránsito según las confirmaciones. Da prioridad a las actualizaciones del juego frente a las copias en segundo plano y adelanta las pruebas breves de conexión.
- En **Connection**, el anfitrión ve la cola, los datos en tránsito y el tamaño de la ventana de transmisión. El ritmo del calendario también depende del tiempo de cálculo y de lo que tarde cada jugador en aplicar los datos.

**Todo el grupo y el servidor dedicado deben actualizarse a rc.10.** El protocolo ha cambiado. Si usas rc.8 o rc.9, [actualiza manualmente](#actualización).

[Lista de cambios](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-Coop-1.0.0-rc.10-Changes.md) · [Resultados de las pruebas de red](https://github.com/palinvita55-del/Geoplanetical-MP/releases/download/v1.0.0-rc.10/Geoplanetical-MP-rc.10-results.md)

## Instalación

1. Instala Geoplanetical **1.2.8** en cada equipo. Comprobad que todos tenéis la misma compilación del juego, la misma versión del mod y los mismos mods activos.
2. Abre [Releases → v1.0.0-rc.10](https://github.com/palinvita55-del/Geoplanetical-MP/releases/tag/v1.0.0-rc.10), despliega **Assets** y descarga **`Geoplanetical-Coop-1.0.0-rc.10-win64.zip`**. Incluye el lanzador y el entorno de ejecución. Los archivos **Source code** y **source.zip** son para desarrollo.
3. Cierra el juego. Extrae **todo el ZIP** en una carpeta independiente, por ejemplo `C:\Games\Geoplanetical MULTIPLAYER`. Deja las carpetas `web`, `mod` y `runtime` junto al EXE.
4. Ejecuta **`Geoplanetical-Coop.exe`**. En el menú principal selecciona **Multiplayer**. Deja el lanzador abierto hasta salir del juego.

Para jugar basta con el contenido del ZIP. No necesitas instalar Rust ni Node.js. El menú de mods del juego no da acceso a la red, así que el lanzador inicia el juego instalado y carga el componente de red en memoria. No copia el juego ni sustituye archivos de Steam. Puedes activar o desactivar **Geoplanetical MULTIPLAYER** en **Mods**. Para jugar en red, inicia el juego desde el lanzador.

> El mod se llamaba Geoplanetical Coop. Conserva el nombre `Geoplanetical-Coop.exe` y su identificador original para que puedas seguir usando tu perfil, la disposición de las ventanas y el archivo de campañas.

<details>
<summary>Iniciar desde la biblioteca de Steam o indicar la ruta del juego</summary>

En el Explorador de archivos, haz clic derecho en el EXE y selecciona **Copiar como ruta de acceso**. Prueba primero a ejecutar el EXE directamente y cierra el juego. Si el campo **Propiedades → General → Parámetros de lanzamiento** de Steam está vacío, añade esta línea con tu ruta.

```text
"C:\Games\Geoplanetical MULTIPLAYER\Geoplanetical-Coop.exe" --steam-launch %command%
```

Si el campo ya contiene parámetros, consérvalos e inicia el EXE directamente. Para volver al inicio normal, quita solo la línea que añadiste.

Si el lanzador no encuentra el juego, abre PowerShell en la carpeta del mod e indica el directorio real de Geoplanetical.

```powershell
.\Geoplanetical-Coop.exe --game "D:\Games\Geoplanetical"
```

</details>

## Idioma de la interfaz y la consola

**En el paquete de rc.10**, abre **Multiplayer → ⚙** (o **Мультиплеер → ⚙**), elige **English** y reinicia el juego. También puedes elegir **Русский**, **Français** o **Язык игры / Auto** para seguir el idioma del juego. Algunas etiquetas siguen en ruso. La guía usa los botones de la compilación desde el código fuente. En rc.10 verás **Open room** para abrir la sala y **Backups** para acceder al archivo.

**En una compilación de esta rama**, abre **Multiplayer → ⚙ → Language**. Puedes elegir **Русский**, **English**, **Deutsch** o **简体中文** (chino simplificado), seguir automáticamente el idioma del juego o usar la traducción parcial al francés. La interfaz aún no incluye español. Para seguir los pasos de esta guía, selecciona **English**.

Cada participante puede cambiar el idioma de inmediato sin salir de la sala. Los nombres de los jugadores y servidores y los mensajes del chat se conservan tal como se escribieron. El cambio también se aplica a los nuevos mensajes del lanzador. Los diagnósticos del juego, de Windows y de otras bibliotecas pueden conservar su idioma original.

El lanzador guarda la preferencia en `%LOCALAPPDATA%\Geoplanetical Coop\language.txt`. Para elegir el idioma desde el primer mensaje de la consola en un solo inicio, usa `--lang ru`, `--lang en`, `--lang de` o `--lang zh`. Este comando de PowerShell comprueba la compatibilidad en inglés.

```powershell
.\Geoplanetical-Coop.exe --lang en --compatibility
```

## Actualización

**Actualiza manualmente el paquete de rc.10 y las versiones anteriores.** Los lanzadores antiguos pueden mostrar un error de acceso a GitHub o HTTP 301. Puedes descargar el archivo sin iniciar sesión.

1. Haz una copia de la campaña y cierra el juego. Acordad qué versión del mod usará todo el grupo.
2. Abre la [lista de versiones](https://github.com/palinvita55-del/Geoplanetical-MP/releases) y descarga el archivo **win64.zip** que corresponda a tu versión del juego.
3. Extrae el contenido en una carpeta independiente y ejecuta `Geoplanetical-Coop.exe` desde allí. Actualiza la ruta de los accesos directos y los parámetros de Steam si los usas. Conserva la carpeta anterior hasta comprobar la campaña.

En el primer inicio, el lanzador actualiza el descriptor del mod en tu perfil. Si al volver a una versión anterior el lanzador pide su antiguo `mod.json`, cierra el juego, guarda aparte el archivo actual y copia el original desde la carpeta `mod` de la versión anterior a `%APPDATA%\Geoplanetical\mods\geoplanetical-coop`.

**Las compilaciones de `main`** pueden consultar las versiones públicas sin iniciar sesión en GitHub ni pedir las credenciales guardadas de Git.

1. Desde el menú principal, abre **Multiplayer → ⚙ → Updates**.
2. Para recibir versiones **rc**, elige **Stable and preview**. El canal **Stable** omite las preliminares.
3. Pulsa **Check**. Si hay una actualización, sal de la sala, vuelve al menú principal, pulsa **Update and restart** y confirma con **Install**.
4. Tras reiniciar, comprueba la versión en el título de la ventana **Network play**.

![Canal de versiones estables y preliminares con la comprobación al inicio activada](screenshots/updates.png)

**Check GitHub at startup** busca actualizaciones en segundo plano. Tú confirmas la instalación. Puedes desactivar la búsqueda para jugar sin conexión. Cambiar de canal no restaura una versión anterior.

Con el juego cerrado, ejecuta `Обновить.cmd` en la carpeta de la compilación de `main` para usar el canal elegido. Para versiones preliminares también puedes ejecutar `.\Geoplanetical-Coop.exe --update --preview` en PowerShell.

Si el lanzador conservó la versión anterior, cierra el juego y ejecuta `Откатить.cmd` para restaurarla. La versión del juego en Steam se mantiene.

Tras actualizar, inicia el EXE desde la carpeta principal y conserva las subcarpetas `versions`. Si mueves la instalación, corrige la ruta en Steam. Guarda por primera vez en una ranura nueva. Volver a rc.5 requiere Geoplanetical 1.2.7.

## Primera partida

### Anfitrión

1. Elige **Multiplayer → Host**. Indica tu nombre, el del servidor y el número de plazas.
2. En **Host network**, elige Ethernet o Wi-Fi para jugar en red local. Si tus amigos usan Radmin VPN, selecciona su adaptador. Puedes poner una contraseña.
3. Pulsa **Open session → Copy invite**. Envía a tus amigos la invitación `GC5-…` o facilita la dirección y el código de sesión por separado. Envía la contraseña aparte.

<details>
<summary>Ver la pantalla de creación de la sala</summary>

![Formulario con el nombre, la red, las plazas y la contraseña](screenshots/connect.png)

La captura usa `127.0.0.1` para una prueba en un solo equipo. Para jugar desde otros equipos, elige un adaptador al que puedan conectarse los invitados.

</details>

### Invitado

1. Pulsa **Multiplayer → Join**, escribe tu nombre y pega la invitación en el campo inferior.
2. Introduce la contraseña si se solicita y pulsa **Connect**.
3. En la sala de espera elige país y partido. Escribe el nombre del país y pulsa **Enter** para buscarlo. El partido gobernante es la opción predeterminada. Para observar, marca **Spectator · no country or party**. Pulsa **Ready** y vuelve a confirmar si cambias de rol.

**Puedes jugar por LAN sin internet** si el juego base arranca sin conexión. Para que la sala aparezca en las búsquedas, el anfitrión activa **Show on the selected network** antes de crearla. Los invitados usan **Join → Local network → Find rooms**. Las salas están ocultas por defecto. Si la sala es visible y no tiene contraseña, cualquiera de la red elegida puede entrar. Tu nombre se guarda en tu equipo.

<details>
<summary>Configurar la red local y Steam P2P</summary>

Para jugar por LAN, conectaos al mismo router o a la misma red cableada. Comprobad que Geoplanetical arranca en cada equipo con Steam en modo sin conexión. En Windows, permite conexiones entrantes solo en una red privada de confianza. El juego usa TCP 41941 mediante `Geoplanetical-Coop.exe` y la búsqueda de salas usa UDP 41942 mediante `runtime\node.exe`. Si la búsqueda falla por LAN o VPN, usa una invitación. La LAN no requiere redirigir puertos en el router.

Para el modo experimental **Steam P2P**, ambos participantes deben tener Steam abierto y conectado. El anfitrión elige este modo e introduce los SteamID64 de los invitados separados por comas. El invitado introduce la dirección `steam:ID` recibida y el código de sesión. Una conexión directa puede revelar tu dirección de red a la otra persona. Aún no se ha probado la conexión entre cuentas distintas. Si hay problemas, usa LAN o Radmin VPN.

</details>

Cuando todos estén listos, el anfitrión pulsa **Start game**. Esperad a ver **In game** y **Watching** antes de quitar la pausa. El anfitrión carga la campaña y elige la velocidad. Los invitados pueden unirse con la partida en curso. Usad una sola ventana del juego por equipo.

### Tiempo compartido y pausa

**La barra espaciadora o el botón de pausa** detienen la partida para todos. Cualquier jugador que controle un país puede reanudarla a la última velocidad del anfitrión. Si no había elegido ninguna, se usa la primera. La pausa automática al abrir una ventana solo afecta al invitado que la abrió. Los espectadores solo pausan su propia vista.

**Cada día de juego**, el anfitrión espera a que todos los jugadores confirmen la fecha actual. Una conexión lenta retrasa el calendario de todo el grupo. Durante la transmisión las fechas pueden diferir brevemente en un día. El día siguiente solo comienza cuando todos han confirmado el actual. El tiempo perdido no se acumula. Pasa el puntero por **Multiplayer** para ver a quién se espera. Los espectadores y las personas sin plaza de jugador en la sala de espera no afectan al ritmo.

Para cambiar de país, vuelve al menú principal, elige país y partido de nuevo y confirma que estás listo. Pulsa **Leave lobby** para salir. El anfitrión termina la sesión con **Close session**. La × junto a un participante desconectado libera su plaza.

![Los dos jugadores han elegido países distintos y están listos para empezar](screenshots/lobby.png)

## Funciones

<details>
<summary>Guía de pestañas</summary>

| Pestaña | Qué puedes hacer |
| --- | --- |
| Room | Configurar reglas, acceso, reservas de plazas y plantillas |
| Team | Repartir permisos, transferir el liderazgo y acordar decisiones y tareas |
| Negotiations | Crear un grupo, invitar a un mediador y firmar un acuerdo |
| Map | Colocar marcas, enviar coordenadas, guardar ubicaciones y compartir la cámara |
| Archive | Continuar una campaña, exportar una copia o cambiar de anfitrión |
| Connection | Consultar la latencia y el tráfico, abrir el registro y volver a solicitar datos |
| World | Explorar indicadores de países y eventos como espectador |

</details>

### Un país en común o varios Estados

| Modalidad | Cómo jugar |
| --- | --- |
| Mismo país y partido | Elegid el mismo rol y repartid las tareas. Un jugador puede ocuparse del presupuesto y la construcción, y otro de la diplomacia y la defensa. |
| Mismo país, partidos distintos | Elegid el mismo país y partidos distintos. Usad el canal nacional en común y el de cada partido para planes privados. |
| Países distintos | Dirigid vuestros Estados, coordinad acciones, firmad la paz o librad guerras independientes. |
| Espectador | Sigue el mapa mundial, las guerras y los cambios de fronteras sin elegir país ni partido. |

El primer jugador que elige un país se convierte en su líder. En **Team**, el líder o el anfitrión reparte permisos en seis áreas. Se puede transferir el liderazgo, compartir tareas y acordar decisiones sobre la guerra y la paz. Siguen vigentes las restricciones del juego para cada partido. El anfitrión también puede formar parte de la oposición.

Cada jugador da órdenes dentro de sus atribuciones. El anfitrión las procesa por turno. Si dos personas cambian el mismo ajuste, prevalece el último valor aceptado. El reparto de cargos queda en manos de los jugadores.

<details>
<summary>Ver la distribución de permisos</summary>

![Permisos de economía, defensa, diplomacia, partido, construcción y asuntos internos](screenshots/team.png)

</details>

### Chat y negociaciones

El chat funciona en la sala de espera y en el mapa. Escribe y pulsa **Enter** o **Send**. Minimiza la ventana con **×** o **Esc**. El botón indica cuántos mensajes quedan sin leer. El anfitrión guarda en memoria los últimos 80 mensajes públicos, de hasta 320 caracteres cada uno. Los recién llegados también pueden leerlos.

- Alterna entre el chat general, los canales del país y del partido, los mensajes directos y los grupos privados. Puedes citar mensajes, mencionar a jugadores e invitar a un mediador. El anfitrión puede fijar mensajes.
- En la ventana de paz, envía una propuesta a otro país. El destinatario ve las condiciones y el plazo para aceptar, rechazar o presentar una contraoferta. El remitente puede retirar la propuesta antes de recibir respuesta.
- Dos países pueden declarar la guerra al mismo objetivo uno tras otro. Para abrir frentes independientes, cada uno debe declarar su propia guerra mediante la diplomacia. Cada conflicto tendrá órdenes, puntuación de guerra y tratado de paz propios. Una provincia solo se puede obtener una vez. Al entrar como aliado, ambos participan en la misma guerra.
- En **Negotiations** podéis firmar un acuerdo por escrito. Cumplirlo queda en manos de los jugadores. Las condiciones de paz se aplican mediante la ventana de paz habitual.

![Propuesta de paz de Ucrania a Rusia con tres opciones de respuesta](screenshots/peace.png)

<details>
<summary>La paz entre jugadores y dos guerras independientes</summary>

1. Si controlas el gobierno ruso, por ejemplo, abre la guerra con Ucrania y la ventana habitual de negociación. Elige las condiciones, revísalas y firma la oferta. Para una paz sin exigencias, retira todas las demandas. La guerra continúa mientras se estudia la propuesta.
2. Si un jugador controla el gobierno ucraniano, recibirá una tarjeta con la oferta. Basta una respuesta del partido gobernante. Tras la firma, comprobad las listas de guerras de ambos bandos. El juego decide por los países de la IA.
3. **Make a counteroffer** abre la negociación. La oferta inicial sigue vigente hasta enviar la contraoferta. El remitente puede pulsar **Withdraw offer**. Las propuestas retiradas o sustituidas ya no admiten respuestas. Cada versión del tratado se aplica una sola vez.
4. El plazo de respuesta es de 30 días de juego, incluido el día del envío. Tras un rechazo, el remitente debe esperar 30 días. La otra parte puede ofrecer condiciones de inmediato. Si el partido firmante pierde sus atribuciones, reiniciad las negociaciones.

Dos guerras independientes no requieren ajustes especiales en la sala. No se puede iniciar una segunda guerra entre los mismos dos países. Si ambas plazas de guerra están ocupadas, el juego rechazará otra declaración.

No se puede exigir una provincia ocupada por un participante de otra guerra ni quitarle a un jugador su última provincia en multijugador. Revisa las provincias disponibles tras la primera paz. Si el país sigue existiendo, el segundo conflicto puede continuar hasta que se firme un tratado aparte.

</details>

### Marcas, cámara y planes compartidos

1. Elige un canal de chat. Sus miembros verán las marcas enviadas a ese canal.
2. En **Map**, elige tipo, texto, color y duración. Pulsa **Alt + clic derecho** en un punto de la Tierra. La marca conserva sus coordenadas al girar el globo.
3. Para una flecha, elige dos puntos. Para una línea o una zona, selecciona varios y pulsa **Enter**. **Esc** descarta el borrador.

**Share coordinates** envía el centro de tu vista. Los destinatarios pueden ir allí con **Show on map**. Puedes guardar una ubicación, reunir al grupo, mostrar el cursor o dejar que otra persona siga tu cámara. Comprueba los destinatarios antes de compartir. Si cambia la composición del canal, se interrumpe la transmisión.

<details>
<summary>Ver las herramientas del mapa</summary>

![Tipo de marca, color, duración, envío de coordenadas y controles de cámara](screenshots/map-tools.png)

</details>

### Espectadores

Los invitados pueden elegir observar desde el principio. Al hacerlo se borra y oculta la selección de país y partido. Cada espectador ocupa una plaza. El anfitrión sigue siendo jugador. En una campaña en curso, pulsa **Start spectating**. Puedes consultar el mapa político, la población, el PIB, las guerras y el historial de fronteras. Los espectadores mueven la cámara libremente y pueden chatear. No controlan un país y su salida no pausa la partida.

Gira el globo con el ratón, usa la rueda para acercar o alejar la vista y pasa el puntero por un territorio para ver el país y su población. Abre la lista de guerras para ver los bandos. El anfitrión envía los cambios de fecha, fronteras y guerras. Pulsa **Multiplayer** o **Esc** para abrir la lista de participantes y el chat. El gabinete, las órdenes, las negociaciones privadas y el guardado están desactivados para espectadores.

Para jugar, pulsa **Back to lobby**, desmarca la opción de espectador, elige país y partido y pulsa **Ready**.

![Vista del globo como espectador sin país asignado](screenshots/world-map.png)

### Conexión y ventanas

Arrastra **Multiplayer** con el botón izquierdo o selecciónalo con **Tab** y muévelo con **Alt + flechas**. El juego recuerda su posición. Arrastra la barra de título para mover una ventana y la esquina inferior derecha para cambiar el tamaño. Se guardan ajustes separados para la entrada, la sala de espera y la diplomacia. En ventanas estrechas el chat pasa debajo de la lista de jugadores. Ajusta la opacidad en **⚙**.

Pasa el puntero por el botón para ver los detalles. El globo verde indica una conexión normal, el naranja señala una latencia de al menos 250 ms o una confirmación de día pendiente, y el rojo indica desconexión. Cada invitado ve su ping al anfitrión. El anfitrión ve el ping más alto, con el nombre del invitado y su condición de espectador en la ayuda emergente. Sin invitados, el número se oculta. **Connection** muestra las estadísticas por conexión, el registro de órdenes y el botón **Request refresh** para volver a pedir los datos del juego.

| Teclas | Acción |
| --- | --- |
| **Ctrl + Shift + M** | Abrir o minimizar la ventana multijugador |
| **Ctrl + Shift + H** | Ocultar o mostrar toda la interfaz del mod |
| **Ctrl + Shift + R** | Restablecer posición, tamaño y opacidad de las ventanas |

<details>
<summary>Ver las estadísticas de conexión</summary>

![Pestaña de conexión con ping, variación de latencia, desconexiones y registro de órdenes](screenshots/network.png)

</details>

## Partidas guardadas

### Continuar en solitario como invitado

1. Durante la campaña, elige **Multiplayer → Save a personal copy** o **Esc → Save**. Para guardar una fecha exacta, pulsa antes la **barra espaciadora**.
2. Pon nombre a una ranura nueva y espera la confirmación de escritura. Al finalizar la transferencia tendrás un archivo `.gsav` normal en tu equipo.
3. Sal de la campaña y de la sala. Carga la partida desde el menú habitual de Geoplanetical 1.2.8. Puedes jugar en solitario sin el mod ni el anfitrión. Seguirás con tu país y partido desde el momento de la copia.

Tu partida avanza de forma independiente. Los tratados aceptados se conservan. Las ofertas pendientes quedan en la partida en red. En tu copia la guerra continúa y puedes negociar con la IA. La copia personal excluye el chat, la invitación y la lista de jugadores. Los espectadores no pueden crear copias personales.

<details>
<summary>Si se interrumpe la transferencia</summary>

El anfitrión tiene en cuenta el cálculo del día que ya esté en curso. La velocidad se mantiene, aunque preparar la copia puede causar una breve demora. Incluso si la barra llega al 100 %, espera a que se confirme la escritura.

Si pierdes la conexión, deja el juego abierto. El anfitrión conserva la transferencia incompleta hasta dos minutos. Se reanuda desde el primer bloque que falta y el mod comprueba el SHA-256. Los datos incompletos o dañados no se escriben en la ranura. Pide otra copia si se agota el plazo, cierras el juego o el anfitrión termina la sesión.

</details>

### Reanudar la campaña en grupo

Crea una sala nueva y envía otra invitación. El procedimiento depende del tipo de partida guardada.

| Tipo | Cómo cargarla | Copias que se conservan |
| --- | --- | --- |
| Punto de control del mod | En **Archive**, el anfitrión elige el punto por fecha y jugadores y pulsa **Resume**. | Los seis últimos puntos sin fijar por campaña y versión del juego. Los manuales se fijan automáticamente. |
| Archivo `.gsav` normal del anfitrión | Espera a que estén listos los invitados y abre el menú de carga, también accesible desde **Load game** en la sala. El archivo determina el rol del anfitrión. Los invitados no necesitan un archivo propio. | Las tres últimas copias automáticas por campaña. Se conservan las manuales y las antiguas sin marca de guardado automático. |

El anfitrión puede guardar desde el menú habitual. **Multiplayer → Back up now** crea una ranura independiente `Coop-D<día>-<número>`. Por defecto, se hace una copia cada 30 días de juego o tras 10 minutos si ha cambiado la fecha. También se puede elegir un intervalo de 7 o 90 días o el modo **Manual**.

<details>
<summary>Continuar una campaña antigua y recuperar los roles</summary>

Conserva el original antes de pasar de 1.2.7 a 1.2.8. El anfitrión puede abrir el punto de control anterior y continuar en 1.2.8.

Para partidas de 0.5.0 y 0.5.1, el mod busca en el equipo del anfitrión la última lista de participantes que coincida con la campaña y la fecha. Las plazas se recuperan según los perfiles locales, independientemente del nombre en el chat. Comprueba el rol sugerido y pulsa **Ready**. Puedes cambiarlo antes de entrar. Si se desconoce la lista, elegid los roles a mano. Los espectadores quedan sin país aunque la lista antigua les asignara uno.

</details>

### Cambiar de anfitrión

1. El futuro anfitrión permite recibir copias en **Archive**. El actual lo designa como suplente y pulsa **Transfer hosting**.
2. Esperad la confirmación y comparad el identificador corto de la copia con el del archivo. Puede haber varias copias de la misma fecha.
3. Todos vuelven al menú. El nuevo anfitrión crea una sala, elige la copia confirmada en el archivo, selecciona su país y partido y envía las invitaciones. Pueden perderse las acciones posteriores a la última copia transferida.

Al empezar otra campaña, abandonar el rol o reiniciar el cliente, volved a autorizar la recepción de copias y a designar al suplente.

El archivo `.gcpack` sirve para transferir una campaña multijugador. Puede incluir la lista de participantes, identificadores de perfil y parte del chat general. Compártelo solo con personas de confianza.

## Ayuda

| Problema | Qué comprobar |
| --- | --- |
| GitHub devuelve 404 o el lanzador indica un error de acceso | Descarga **win64.zip** manualmente desde [Releases](https://github.com/palinvita55-del/Geoplanetical-MP/releases). Consulta [Actualización](#actualización). |
| Falta el botón **Multiplayer** | Ejecuta el EXE del mod, comprueba **Mods → Geoplanetical MULTIPLAYER** y reinicia el juego. Prueba **Ctrl + Shift + H** y **Ctrl + Shift + R**. |
| El invitado no encuentra la sala | Revisad los adaptadores y usad una invitación. En la red privada de confianza, el juego usa TCP 41941 y la búsqueda, UDP 41942. |
| Se rechaza la entrada tras actualizar | Comparad las versiones del juego, del mod y los demás mods activos. Ejecuta `Проверить файлы.cmd` y `Проверить игру.cmd`. Busca conflictos con mods que usen scripts. |
| La fecha no avanza | Pasa el puntero por **Multiplayer**. Si aparece un nombre, espera a que termine la sincronización. La partida continuará sola. Si está en pausa, pulsa la **barra espaciadora**. |
| Un invitado pierde la conexión | Deja el juego abierto para reconectar. Tras reiniciar, elige **Join → Recent**. Si el anfitrión ha vuelto a crear la sala, pide otra invitación. |

Las opciones principales son LAN y Radmin VPN. Steam P2P y el chat de voz son experimentales. Juega en una red de confianza. Los mensajes pasan por el anfitrión. Mantén en privado las invitaciones, los archivos de perfil y las campañas archivadas.

<details>
<summary>Pausas automáticas y reconexión</summary>

El mod comprueba la fecha, el país, el partido, los permisos y las guerras. Si detecta una discrepancia en dos comprobaciones consecutivas, vuelve a pedir los datos. Pulsa **Refresh map** para comprobarlos manualmente.

Cuando un jugador se desconecta, la partida se pausa para todos. Pulsa la **barra espaciadora** tras su regreso o al liberar la plaza. Revisa la última acción después de reconectar. Las órdenes cuyo resultado se desconoce no se repiten automáticamente.

El ping incluye el tiempo de transmisión y la espera hasta que el mod procesa los mensajes en ambos equipos. Si solo sube al transferir partidas, el anfitrión puede limitar la velocidad en **Room**. Si hay retrasos incluso con la sala vacía, compara la LAN y la VPN si dispones de ambas.

Tras una desconexión, la plaza se reserva hasta cinco minutos. Si el juego se cierra inesperadamente, abre el lanzador, elige **Join → Recent**, selecciona la sala y pulsa **Connect**. Vuelve a introducir la contraseña si hace falta. Para recuperar tu rol necesitas la sesión abierta, la plaza reservada y el mismo perfil. Si sales expresamente o te expulsan, la plaza queda libre. Si el anfitrión reinicia, debe crear otra sala y cargar la copia compartida.

</details>

<details>
<summary>Historial de conexiones y perfil local</summary>

`%LOCALAPPDATA%\Geoplanetical Coop\network-v5.json` almacena hasta seis conexiones recientes, salas favoritas, códigos de invitación, datos de reconexión y hasta 96 registros de participantes de campañas. Los datos de reconexión duran 24 horas desde la entrada correcta. La plaza en una sala abierta se reserva hasta cinco minutos. El perfil no guarda contraseñas.

No compartas este archivo. **Clear** en las sesiones recientes borra el historial de conexiones y los datos de reconexión. Las listas de participantes de las campañas permanecen en el perfil.

</details>

<details>
<summary>Compatibilidad, desactivación y desinstalación</summary>

Si la suma de comprobación de la simulación deja de coincidir tras actualizar el juego, espera una versión compatible del mod. No sustituyas archivos de Steam para eludir la comprobación. La interfaz local de depuración del lanzador en `127.0.0.1` debe ser accesible solo desde este equipo.

Para desactivar el mod, desmárcalo en **Mods** y reinicia el juego. Para quitarlo, cierra el juego y el lanzador, elimina la línea que añadiste en Steam y guarda las campañas que quieras conservar. Borra la carpeta de instalación del mod y `%APPDATA%\Geoplanetical\mods\geoplanetical-coop\mod.json`. Si también quieres borrar el historial y las listas de participantes, elimina el archivo de perfil por separado. Conserva las partidas normales y los demás mods.

</details>

## Más información

[120 funciones y limitaciones (en ruso)](../ВОЗМОЖНОСТИ.md) · [Pruebas para desarrolladores (en ruso)](TESTING.md) · [Galería](screenshots) · [Todas las versiones](https://github.com/palinvita55-del/Geoplanetical-MP/releases)

## Compilar desde el código fuente

Estas instrucciones se aplican a esta rama. Para las versiones publicadas, consulta el [código de rc.10 para Geoplanetical 1.2.8](https://github.com/palinvita55-del/Geoplanetical-MP/tree/v1.0.0-rc.10#сборка-из-исходников) o el [archivo de 0.5.1 para Geoplanetical 1.2.7](https://github.com/palinvita55-del/Geoplanetical-MP/tree/v0.5.1).

Para jugar, usa el ZIP win64. Incluye cuatro módulos de comprobación dentro del juego. El archivo de código fuente incluye todas las pruebas, el código del lanzador y la configuración de compilación. Extráelo en una carpeta independiente. Si usas ese archivo, ejecuta allí `git init` para que el lanzador reconozca la copia de trabajo sin un manifiesto de versión.

Para compilar el lanzador necesitas Rust compatible con la edición 2024 y las herramientas de MSVC. Para ejecutarlo, coloca el ejecutable de Node.js 24.22.1 para Windows de 64 bits en `runtime/node.exe`. El ZIP listo para jugar ya incluye ambos ejecutables.

```powershell
cargo test --locked --release
cargo build --locked --release
Copy-Item -LiteralPath .\target\release\geocoop.exe -Destination .\Geoplanetical-Coop.exe
```

`src` contiene el lanzador y el transporte de red. En `web` están la interfaz, las sesiones de red y el adaptador del juego. Las pruebas se encuentran en `tests`. Consulta los comandos y resultados esperados en `docs/TESTING.md` del archivo de código fuente. Las licencias de terceros están en [THIRD-PARTY-NOTICES.txt](../THIRD-PARTY-NOTICES.txt) y [runtime/LICENSE](../runtime/LICENSE).
