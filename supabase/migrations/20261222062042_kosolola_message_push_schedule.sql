select cron.schedule('kosolola-message-push','10 seconds','select kosolola_push_private.dispatch()');
