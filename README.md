# Pokéfolio

Pokéfolio permet de parcourir les éditions du JCC Pokémon en français, en anglais et en japonais, de suivre ses exemplaires et d’estimer la valeur de sa collection en euros.

Le catalogue et l’historique Cardmarket sont accessibles sans compte. Les prix CardTrader par langue, état et finition se déverrouillent avec un mot de passe partagé.

## Démarrer en local

Avec [Node.js 24](https://nodejs.org/), ouvrir un terminal à la racine du dépôt, dans le dossier contenant `index.html`. Aucune dépendance à installer.

```sh
node serve.mjs
```

Ouvrir [Pokéfolio sur cet ordinateur](http://127.0.0.1:5500/). Pour arrêter le serveur, utiliser **Ctrl+C**. L’extension **Go Live** de VS Code fonctionne aussi. Utiliser un seul serveur à la fois sur le port 5500.

Dans le catalogue, choisir une langue et une édition. Cliquer sur **+** pour ajouter une carte ou sur sa photo pour consulter les prix. Dans **Mes exemplaires**, utiliser **Ajouter une ligne** pour distinguer deux états ou finitions.

**La collection reste dans le navigateur.** Conserver le même profil, la même adresse et le même port pour la retrouver. GitHub Pages et le site local ont des collections distinctes. Effacer les données du site supprime les exemplaires enregistrés.

## Activer les prix CardTrader en local

Cette étape est facultative. Pour consulter les offres, choisir l’euro sur CardTrader et récupérer son jeton dans [Full API App](https://www.cardtrader.com/en/full_api_app).

1. Créer `pokefolio.env` **dans le dossier parent du dépôt**. Par exemple, si le projet est dans `~/Projets/Pokefolio/`, placer le fichier dans `~/Projets/pokefolio.env`.
2. Copier le modèle ci-dessous et remplacer les deux premières valeurs. Utiliser le jeton seul, sans le préfixe `Bearer`, et un mot de passe aléatoire unique d’au moins 20 caractères.

```dotenv
CARDTRADER_TOKEN="votre_jeton_cardtrader"
POKEFOLIO_PASSWORD="votre_mot_de_passe_aleatoire"
CARDTRADER_SETS="151"
```

3. Dans un deuxième terminal à la racine du dépôt, lancer le calcul.

```sh
node --env-file=../pokefolio.env cardtrader.mjs
```

4. Quand le terminal affiche le nombre de prix chiffrés, cliquer sur **Prix par état** dans Pokéfolio et saisir uniquement le mot de passe partagé.

`CARDTRADER_SETS` limite le calcul aux éditions dont le nom contient le texte indiqué. Supprimer cette ligne pour traiter toutes les éditions compatibles. Relancer la commande pour générer un nouveau relevé, puis cliquer sur **Actualiser les prix** pour le charger.

Le fichier local `pokefolio.env` contient les secrets en clair. Le garder hors du dépôt et ne jamais le partager. Git ignore les fichiers d’environnement et le relevé généré `data/cardtrader.bin`.

## Publier sur GitHub Pages

Le workflow [Pokéfolio](.github/workflows/prices.yml) génère le relevé chiffré et déploie le site. Il se lance manuellement et chaque jour à 06 h 17 UTC.

1. Dans **Settings → Secrets and variables → Actions**, créer les deux secrets séparément avec **New repository secret**. Coller chaque valeur seule, sans guillemets. Pour limiter les éditions, passer par l’onglet **Variables**.

   | Nom | Type | Valeur |
   | --- | --- | --- |
   | `CARDTRADER_TOKEN` | Secret | Jeton API CardTrader |
   | `POKEFOLIO_PASSWORD` | Secret | Mot de passe partagé de Pokéfolio |
   | `CARDTRADER_SETS` | Variable facultative | `151` pour un premier essai |

2. Dans **Settings → Pages → Build and deployment → Source**, choisir **GitHub Actions**.
3. Vérifier que `.github/workflows/prices.yml` et `.gitignore` sont inclus dans le commit, puis envoyer les changements sur `main`.
4. Dans **Actions → Pokéfolio → Run workflow**, sélectionner `main` et confirmer. Une fois la publication terminée, ouvrir le site et choisir **Prix par état**.

Un push seul ne déclenche pas la publication. Pour publier immédiatement, relancer le workflow. Un échec du calcul préserve la dernière version en ligne. GitHub peut suspendre les exécutions planifiées après 60 jours sans activité sur un dépôt public.

Le site et le fichier chiffré sont publics. Partager uniquement le mot de passe de Pokéfolio avec les personnes autorisées. Le navigateur déchiffre les prix en mémoire. **Verrouiller** ou recharger la page ferme l’accès aux prix privés.

## Lire les prix

- **CardTrader** affiche le minimum, la médiane et le nombre de vendeurs pour une langue, un état et une finition. Le calcul retient l’offre la moins chère de chaque vendeur, hors livraison. Il exclut notamment les lots, les cartes gradées, les cartes signées et les premières éditions.
- **Ma collection** privilégie le prix personnel saisi. Sinon, une fois les prix déverrouillés, chaque exemplaire renseigné utilise la médiane correspondante. Un tiret indique une cote absente. Les exemplaires sans prix sont comptés à part. Le mode verrouillé et l’état **À préciser** utilisent la tendance générale.
- **Cardmarket** fournit la tendance et l’historique à 7, 30 et 90 jours, toutes langues et tous états confondus. **Actualiser les prix** recharge le guide et, si les prix sont déverrouillés, le dernier relevé CardTrader publié.

## Sources

[TCGdex](https://tcgdex.dev/fr/) fournit les catalogues et les visuels. Le [guide Cardmarket](https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_6.json) et son [archive communautaire](https://github.com/ZyzyThePizi/pokemon-price-data) alimentent la tendance et l’historique. La disponibilité des images et des prix varie selon les éditions.

[API CardTrader](https://www.cardtrader.com/en-EU/docs/api/full/reference) · [Guide des états](https://static.cardtrader.com/fr/guides/condition-guide.html) · [Conditions d’utilisation](https://static.cardtrader.com/fr/pages/terms-of-service)

Pokéfolio est un projet personnel indépendant. Les illustrations appartiennent à leurs titulaires respectifs. Les licences de [TCGdex](data/TCGdex-LICENSE.txt) et de [DM Sans](assets/OFL.txt) sont incluses.
