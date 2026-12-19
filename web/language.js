// Static interface labels only. Player input, nicknames, custom room names and
// campaign data must remain in their original language.
function coopLabels(){
    const table=new Map();
    const rows=[
        ['Мультиплеер','Multiplayer','Multijoueur'],
        ['Лобби','Lobby','Salon'],['Комната','Room','Session'],['Команда','Team','Équipe'],
        ['Переговоры','Negotiations','Négociations'],['Карта','Map','Carte'],['Архив','Backups','Archives'],
        ['Связь','Connection','Connexion'],['Мир','World','Monde'],['Чат','Chat','Discussion'],
        ['Создать','Host','Créer'],['Войти','Join','Rejoindre'],['Ваше имя','Your name','Votre nom'],
        ['Название сервера','Server name','Nom du serveur'],['Сеть ведущего','Host network','Réseau hôte'],
        ['Мест','Seats','Places'],['Пароль · по желанию','Optional password','Mot de passe facultatif'],
        ['Открыть сессию','Open room','Ouvrir la session'],['Подключиться','Connect','Se connecter'],
        ['Обновить','Refresh','Actualiser'],['Локальная сеть','Local network','Réseau local'],
        ['Адрес ведущего','Host address','Adresse de l’hôte'],['Код сессии','Session code','Code de session'],
        ['Скопировать приглашение','Copy invite','Copier l’invitation'],['Участники','Players','Participants'],
        ['Страна','Country','Pays'],['Роль и партия','Role and party','Rôle et parti'],
        ['Готов','Ready','Prêt'],['Не готов','Not ready','Pas prêt'],['Снять готовность','Unready','Annuler'],
        ['Начать игру','Start game','Démarrer'],['Начать наблюдение','Spectate','Observer'],
        ['Наблюдатель · без страны и партии','Spectator · no country or party','Spectateur · sans pays ni parti'],
        ['Наблюдение','Spectating','Observation'],['Вернуться в лобби','Back to lobby','Retour au salon'],
        ['Загрузить сохранение','Load game','Charger'],['Сохранить для себя','Save personal copy','Sauvegarder pour moi'],
        ['Обновить состояние карты','Refresh map','Actualiser la carte'],['Резервная копия','Back up','Sauvegarder'],
        ['Резервные копии','Backups','Sauvegardes'],['Выйти','Leave','Quitter'],['Выйти из лобби','Leave lobby','Quitter le salon'],
        ['Закрыть сессию','Close room','Fermer la session'],['Участники и чат','Players and chat','Joueurs et discussion'],
        ['Отправить','Send','Envoyer'],['Говорить','Hold to talk','Parler'],['Общий чат','Public chat','Discussion générale'],
        ['Моя страна','My country','Mon pays'],['Моя партия','My party','Mon parti'],
        ['Наблюдатели','Spectators','Spectateurs'],['Дипломатия','Diplomacy','Diplomatie'],
        ['Принять','Accept','Accepter'],['Отклонить','Decline','Refuser'],['Предложение мира','Peace offer','Offre de paix'],
        ['Встречные условия','Counteroffer','Contre-proposition'],['Отозвать предложение','Withdraw offer','Retirer l’offre'],
        ['Предложить свои условия','Counteroffer','Faire une contre-proposition'],
        ['Фильтры и случайная страна','Filters and random selection','Filtres et tirage au sort'],
        ['Случайная','Random','Aléatoire'],['Ведущий','Host','Hôte'],['Гость','Guest','Invité'],
        ['Окна и горячие клавиши','Windows and shortcuts','Fenêtres et raccourcis'],
        ['Скрыть всё','Hide all','Tout masquer'],['Сбросить окна','Reset windows','Réinitialiser'],
        ['Прозрачность','Opacity','Opacité'],['Только глобус','Globe only','Globe seul'],
        ['Автоскрытие','Auto hide','Masquage automatique'],['Экономный режим','Low resources','Mode économique'],
        ['Без сигналов','Mute sounds','Couper les sons'],['Без голосов','Mute voice','Couper les voix'],
        ['Шрифт','Font','Police'],['Размер кнопки','Button size','Taille du bouton'],['Акцент','Accent','Couleur'],
        ['Резервный ведущий','Standby host','Hôte de secours'],['Фоновая копия','Replicate','Répliquer'],
        ['Передать ведение','Transfer host','Changer d’hôte'],['Сделать копию','Create backup','Sauvegarder'],
        ['Продолжить','Resume','Continuer'],['Проверить','Verify','Vérifier'],['Закрепить','Pin','Épingler'],
        ['Открепить','Unpin','Détacher'],['Экспорт','Export','Exporter'],['Сохранить','Save','Enregistrer'],
        ['Описание комнаты','Room description','Description'],['Параметры ведущего','Host settings','Paramètres de l’hôte'],
        ['Подтверждать вход','Approve joins','Approuver les entrées'],['Допустить','Admit','Accepter'],
        ['Экономика','Economy','Économie'],['Оборона','Defence','Défense'],['Партия','Party','Parti'],
        ['Строительство','Construction','Construction'],['Внутренние дела','Domestic affairs','Affaires intérieures'],
        ['Согласовывать войну и мир','Vote on war and peace','Vote sur la guerre et la paix'],
        ['Применить','Apply','Appliquer'],['Передать руководство','Transfer leadership','Transférer la direction'],
        ['Закрытая группа','Private group','Groupe privé'],['Назначить','Assign','Attribuer'],['Общие задачи','Shared tasks','Tâches communes'],
        ['Создать канал','Create channel','Créer un canal'],['Мирные переговоры','Peace talks','Négociations de paix'],
        ['Пригласить посредника','Invite mediator','Inviter un médiateur'],['Подписать','Sign','Signer'],
        ['Предложить','Propose','Proposer'],['Добавить','Add','Ajouter'],['Одобрить','Approve','Approuver'],
        ['Все решения','All decisions','Toutes les décisions'],['Журнал изменений','Changes','Modifications'],
        ['Уведомления','Notifications','Notifications'],['Журнал команд','Command history','Historique des commandes'],
        ['Переподключиться','Reconnect','Se reconnecter'],['События','Events','Événements'],
        ['Координаты в чат','Share coordinates','Partager les coordonnées'],['Позвать сюда','Rally here','Rassembler ici'],
        ['Сохранить себе','Bookmark','Ajouter aux favoris'],['На карте','Show on map','Voir sur la carte']
    ];
    const pref=localStorage.getItem('gc.lang')||'auto';
    const lang=(pref==='auto'?document.documentElement.lang:pref)?.slice(0,2).toLowerCase();
    for(const [ru,en,fr] of rows)table.set(ru,lang==='fr'?fr:lang==='en'?en:ru);
    return {lang,translate:s=>table.get(s)||s};
}
