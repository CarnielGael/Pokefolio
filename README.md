# Pokéfolio

Catalogue Pokémon de démonstration en HTML, CSS et JavaScript. Les données consultées le 29 décembre 2026 sont incluses. Aucun paquet à installer et aucune clé d’API à renseigner.

## Démarrer avec VS Code

1. Décompresser l’archive et ouvrir le dossier contenant `index.html`.
2. Cliquer sur **Go Live** avec l’extension Live Server de VS Code.
3. Ouvrir une carte pour voir son grand visuel, sa cote et son historique. La première édition affichée est Pokémon 151.

Le thème sombre est activé par défaut. Utiliser le soleil ou la lune dans la barre du haut pour changer de thème. Le navigateur mémorise ce choix.

Une connexion est utile pour la plupart des images, les fiches détaillées, les graphiques et les mises à jour. Les premières vignettes françaises de Pokémon 151 et quelques historiques sont inclus à titre d’exemple.

## Démonstration en une minute

- Ouvrir Bulbizarre, choisir **90 j** et survoler ou toucher la courbe pour consulter les relevés. Les dates reflètent les observations disponibles. La variation compare la première et la dernière observation affichées.
- Ajouter deux exemplaires avec **+**. Dans **Ma collection**, la valeur compte les deux exemplaires et la progression ne compte la carte qu’une fois. Pour en retirer un, ouvrir sa fiche et cliquer sur **−**.
- Choisir **Toutes les éditions**, rechercher « Dracaufeu » et trier par prix décroissant. Pour cibler un numéro, saisir par exemple `#006`.
- Passer de **Français** à **English** ou **日本語**. Chaque langue a son propre album. Les quantités sont enregistrées dans le navigateur, sur la même adresse et le même port. Effacer les données du site efface aussi la collection.

## Prix et langues

**Actualiser les prix** télécharge un seul fichier pour tous les produits référencés. Le site conserve le dernier guide valide dans le cache du navigateur quand celui-ci est disponible. Au démarrage, il tente une actualisation si le guide date de plus de 36 heures.

Le prix principal est la tendance Cardmarket de la version de référence. Plusieurs langues et états peuvent correspondre au même produit. Une édition japonaise peut avoir son propre identifiant. Le champ Reverse est informatif quand les deux finitions partagent un produit. La valeur de collection utilise toujours la version de référence. Les cartes sans cote sont exclues de la somme. Les éditions numériques Pokémon Pocket sont incluses pour la consultation.

La courbe utilise des relevés datés. Les moyennes de vente sur 7 et 30 jours sont présentées à part. Si le prix ou la série historique manque, la fiche le signale. Les catalogues et les correspondances entre produits sont communautaires. Vérifier la version, l’état et la langue avant toute transaction.

## Code et données

- `index.html`, `style.css` et `app.js` forment le site. La grille ajoute 60 entrées à la fois au défilement. Les scans sont chargés à la demande.
- `data/fr.json`, `data/en.json` et `data/ja.json` contiennent les éditions avec des lignes compactes `[numéro, nom, image, identifiant Cardmarket, indicateur reverse facultatif]`. Les cartes proviennent des listes [TCGdex](https://tcgdex.dev/fr/). Ouvrir une fiche interroge directement l’[API de détail](https://api.tcgdex.net/v2/fr/cards/sv03.5-001) pour la rareté et l’artiste. Un badge EN signale les illustrations de remplacement dans l’album français.
- `data/market.json` contient le [guide Cardmarket](https://downloads.s3.cardmarket.com/productCatalog/priceGuide/price_guide_6.json) réduit aux produits utilisés. Chaque ligne suit l’ordre `[tendance, minimum, moyenne 7 j, moyenne 30 j, tendance reverse]`.
- L’[archive communautaire pokemon-price-data](https://github.com/ZyzyThePizi/pokemon-price-data) fournit les identifiants par variante issus de TCGdex, des visuels complémentaires, un guide quotidien lisible par le navigateur et les historiques. La courbe charge uniquement le fichier correspondant au reste de la division de l’identifiant par 1 000. Le fichier `data/sample.json` contient des relevés de secours pour 13 cartes.

### Ajouter les futures éditions

L’actualisation depuis le site concerne les prix. Pour reconstruire les trois catalogues et le guide initial à partir des sources en ligne, lancer éventuellement `node data/update.mjs` depuis le dossier du site avec Node.js 22 ou plus récent. Le script réutilise les métadonnées des éditions connues et interroge TCGdex pour les nouveautés. Le site fonctionne sans Node.js.

## Crédits

Prototype local et indépendant. Les cartes et illustrations appartiennent à leurs titulaires respectifs. Les données TCGdex et la police DM Sans sont accompagnées de leurs licences dans les dossiers data et assets. Vérifier les droits de diffusion des visuels et les [conditions de Cardmarket](https://help.cardmarket.com/en/general-terms-and-conditions) avant toute mise en ligne publique.
