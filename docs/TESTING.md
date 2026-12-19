# Проверки Geoplanetical MULTIPLAYER

**1.0.0-rc.8** · Windows x64 · Geoplanetical **1.2.8** · Steam **27533061**

Этот документ входит в архив исходников **source**. Для сборки **win64** откройте [руководство по проверкам на GitHub](https://github.com/palinvita55-del/Geoplanetical-Coop/blob/v1.0.0-rc.8/docs/TESTING.md). Установка и обновление описаны в [README](../README.md).

Выполняйте команды в PowerShell по одной. Перед следующей проверкой дождитесь завершения предыдущей. Если команда завершилась с ошибкой, сохраните её вывод и проверьте версию игры и мода.

## Готовая сборка win64

Откройте PowerShell в основной папке мода, где лежит `Geoplanetical-Coop.exe`.

### Файлы и совместимость

```powershell
.\Geoplanetical-Coop.exe --verify
.\Geoplanetical-Coop.exe --compatibility
```

Первая команда сверяет файлы с `SHA256SUMS.txt`. Если обновление установлено отдельно, лаунчер проверяет и базовую, и активную сборки. Вторая команда проверяет установленную игру и пробует загрузить каталог стран.

Ожидаемая контрольная сумма SHA-256 файла симуляции `simulation-worker.bundle.js` для этой сборки Steam — `8bf0e7fa365029b6397afc550296779d87eda99a2faa3f3292f31daf06419951`.

### Каналы обновлений

Понадобится доступ к приватному репозиторию через настроенный Git или GitHub CLI. Команды запрашивают список выпусков и показывают последнюю подходящую версию. Файлы мода остаются без изменений.

```powershell
.\Geoplanetical-Coop.exe --check --stable
.\Geoplanetical-Coop.exe --check --preview
```

Канал `--stable` включает только стабильные выпуски. Канал `--preview` учитывает также предварительные версии.

### Интерфейс и игра

Закройте игру и лаунчер. Каждый сценарий запускает игру с временным профилем.

```powershell
.\Geoplanetical-Coop.exe --selftest --tools --counter
.\Geoplanetical-Coop.exe --selftest --guest --observer
.\Geoplanetical-Coop.exe --selftest --guest --personal --reconnect
```

| Сценарий | Что проверяет |
| --- | --- |
| Ведущий | Окно мультиплеера, чат, метку на карте, встречные условия и заключение мира, совпадение игровых дат и сохранение |
| Наблюдатель | Вход без выбора страны и партии, наблюдение за миром и переход к управлению страной |
| Гость | Переподключение, создание личного сохранения и его загрузку в одиночной игре |

## Проверки из исходников

Распакуйте архив **source** в отдельную папку. Подготовьте Rust и Node.js и соберите лаунчер по [инструкции в README](../README.md#сборка-из-исходников). Запускайте команды из корня проекта.

### Форматирование, анализ кода и локальные тесты

```powershell
cargo fmt --check
cargo clippy --all-targets --release --locked -- -D warnings
cargo test --release --locked
.\runtime\node.exe --test tests\port.cts tests\policy.cts tests\lobby.cts tests\personal.cts tests\upgrade.cts tests\v1.cts tests\releases.cts tests\updater.cts
.\runtime\node.exe tests\local.cts
```

### Независимые войны

В переменной `$game` укажите каталог установленной игры. Выполните обе проверки в том же окне PowerShell.

```powershell
$game = 'C:\Program Files (x86)\Steam\steamapps\common\Geoplanetical'
.\runtime\node.exe tests\territory.cts "$game"
.\runtime\node.exe tests\independent-wars.cts "$game"
```

- `territory.cts` проверяет захват и освобождение трёх модельных провинций, капитуляцию и допустимость условий мира.
- `independent-wars.cts` запускает в игровой симуляции две независимые войны против Ирака, загружает сохранённое состояние и проверяет раздельное заключение мира. Короткий прогон не проверяет естественный захват провинций в ходе кампании.

### Сетевые сценарии

Запускайте по одному сценарию на одном компьютере с установленной игрой. `SteamMock` имитирует сетевой транспорт Steam. Для проверки реального соединения через Steam и связи между двумя компьютерами проведите отдельную сессию.

```powershell
.\runtime\node.exe tests\network.cts "Этот компьютер" --full --interrupt-save
.\runtime\node.exe tests\network.cts "Этот компьютер" --upgrade
.\runtime\node.exe tests\network.cts "Этот компьютер" --features
.\runtime\node.exe tests\network.cts "Этот компьютер" --transfer
.\runtime\node.exe tests\network.cts SteamMock --full --interrupt-save
.\runtime\node.exe tests\server.cts
```

| Сценарий | Что проверяет |
| --- | --- |
| `--full --interrupt-save` | Сессию на восемь мест, прерывание передачи сохранения, общую дату и завершение войны |
| `--upgrade` | Поиск комнаты, приглашения, пароль, возвращение в прежнюю роль, синхронизацию и паузу при отставании |
| `--features` | Закрытые сообщения, согласование решений, метки, голосование и мирные переговоры |
| `--transfer` | Передачу роли ведущего и восстановление кампании |
| `SteamMock` | Полный сценарий с прерыванием передачи сохранения через имитацию транспорта Steam |
| `server.cts` | Запуск выделенного сервера, создание контрольной точки, штатное завершение и чтение сохранённой копии |
