# Mettre le dashboard en ligne : https://rpf-bot.duckdns.org:8443

Architecture : Internet → Bbox3 (redirection du port 8443) → ton serveur Debian → le bot lui-même en HTTPS (aucun proxy à installer). Le certificat Let's Encrypt est obtenu par validation DNS via DuckDNS : aucun port 80 ni 443 à ouvrir.

## 0. Avant de commencer
1. Régénère tout ce qui était dans le `.env` partagé : token du bot (portail développeur Discord > Bot > Reset Token), secret OAuth (OAuth2 > Reset Secret), clé Gemini, et crée un nouveau `DASHBOARD_JWT_SECRET` avec `openssl rand -hex 32`.
2. Discord Developer Portal > OAuth2 > Redirects : ajoute `https://rpf-bot.duckdns.org:8443/auth/callback` (et retire les anciennes adresses inutilisées).
3. DuckDNS : sur duckdns.org, le sous-domaine `rpf-bot` doit exister. Note ton token (sert au certificat et à la mise à jour de l'IP).

## 1. Réseau domestique (Proximus Bbox3)
1. **IP fixe locale pour le serveur Debian** : dans l'interface de la box (adresse = la passerelle par défaut, voir `ip route | grep default` sur le serveur ; les guides citent 192.168.1.1 ou une adresse en 192.168.129.x), réserve un bail DHCP pour l'adresse MAC du serveur, ou fixe l'IP sur Debian.
2. **Ouvrir le port 8443 chez Proximus** : MyProximus > ton abonnement Internet > Paramètres > mode avancé > ports entrants. Les ports 23, 80, 443, 992, 8023, 8080 et **8443** y sont fermés par défaut. Valide, puis redémarre la box (jusqu'à 24 h d'attente sinon) d'après le tutoriel d'informatiweb.
3. **Redirection de port sur la box** : interface de la box > Access Control > Portmapping > Create new portmap : TCP, port externe **8443** → IP locale du serveur, port **8443**. Les noms exacts des menus varient selon la version du firmware : vérifie à l'écran.
4. **Vérifie que tu as une vraie IP publique** : compare l'IP « WAN » affichée dans la box avec celle de `curl https://ifconfig.me` sur le serveur. Si elles diffèrent, Proximus te met derrière un partage d'IP (CGNAT) et aucune redirection ne fonctionnera : demande une IP publique à Proximus, ou utilise un tunnel (voir « Plan B »).
5. Teste depuis l'extérieur (4G du téléphone, wifi coupé) une fois le service démarré.

## 2. Le serveur Debian
```bash
sudo bash deploy/setup-server.sh              # utilisateur rpfbot, dossiers, pare-feu (SSH + 8443), fail2ban, mises à jour auto
sudo cp -r . /opt/rpf-bot && sudo chown -R rpfbot:rpfbot /opt/rpf-bot
cd /opt/rpf-bot && sudo -u rpfbot npm ci --omit=dev
sudo cp deploy/env.example /opt/rpf-bot/.env   # puis remplis-le avec les nouvelles valeurs
sudo chown rpfbot:rpfbot /opt/rpf-bot/.env && sudo chmod 600 /opt/rpf-bot/.env
```
Mise à jour automatique de l'IP DuckDNS (l'IP Proximus peut changer) :
```bash
echo 'TON_TOKEN_DUCKDNS' | sudo tee /etc/rpf-bot/duckdns.token >/dev/null && sudo chmod 600 /etc/rpf-bot/duckdns.token
echo '*/5 * * * * root /opt/rpf-bot/deploy/duckdns-update.sh' | sudo tee /etc/cron.d/duckdns
```
Certificat HTTPS (renouvelé tout seul) :
```bash
sudo DuckDNS_Token='TON_TOKEN_DUCKDNS' bash /opt/rpf-bot/deploy/install-cert.sh
```
Service :
```bash
sudo cp /opt/rpf-bot/deploy/rpf-bot.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now rpf-bot
sudo systemctl status rpf-bot && journalctl -u rpf-bot -f
cd /opt/rpf-bot && sudo -u rpfbot node src/deploy.js     # enregistre les commandes slash (une fois, et après chaque nouvelle commande)
```

## 3. Vérifications
- `https://rpf-bot.duckdns.org:8443/dashboard.html` s'ouvre avec le cadenas.
- Connexion Discord : tu reviens sur le dashboard connecté.
- `curl -sI https://rpf-bot.duckdns.org:8443/dashboard.html` montre `strict-transport-security`, `content-security-policy` et `x-frame-options: DENY`.
- `sudo ufw status` : seuls 22 et 8443 sont autorisés. `ls -l /opt/rpf-bot/.env` : `-rw-------`.
- Un test d'analyse externe (par exemple SSL Labs, sur le port 8443) ne doit montrer ni TLS 1.0/1.1 ni erreur de certificat.

## 4. Entretien
- Sauvegarde `data/` chaque jour (`tar czf` + copie hors du serveur) : c'est tout le stockage du bot.
- `npm audit` et `npm update` tous les mois ; `sudo apt upgrade` (les correctifs de sécurité s'installent déjà seuls).
- Journal : `journalctl -u rpf-bot --since today`. Les erreurs 401 répétées ou 429 sur `/auth` indiquent des tentatives suspectes.

## Plan B si la Bbox3 bloque (IP partagée ou box impossible à configurer)
- **Tunnel Cloudflare** : le bot sait en lancer un (`DASHBOARD_TUNNEL=1`) mais l'adresse change à chaque démarrage. Pour une adresse fixe, il faut un tunnel nommé avec un domaine à toi.
- **Tailscale** : accès privé entre tes appareils, sans rien ouvrir, mais le dashboard n'est alors pas public.

## Ce qu'il ne faut jamais faire
Laisser `.env` ou `data/` dans une archive partagée ou sur GitHub ; lancer le bot en root ; ouvrir d'autres ports « pour tester » ; désactiver le HTTPS ; donner le rôle Administrateur au bot sans raison.
