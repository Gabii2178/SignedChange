# SignedChange V2 — French transactional email wording, for owner review (Phase G)

Prepared 3 Dec 2026 (Africa/Lagos, UTC+1). Source: `worker/src/email-templates.js` (`T_FR`), Phase G tree.
**Status: IMPLEMENTED (existing templates, unchanged except the one fix below). The French wording itself is UNREVIEWED by a French speaker; nothing was reworded.**
No email was sent. The texts below were rendered locally with placeholders (`[Expéditeur]`, `[Titre]`, `[Destinataire]`, `<lien>`).

## Fixed in Phase G
* In every French email with a button, the fallback line under the button was the **English** sentence "If the button does not work, copy this link:". It is now "Si le bouton ne fonctionne pas, copiez ce lien :" (English mail unchanged). Test: `worker/test/phase-g.mjs` E1/E2. Wording of that new line is also on the review list.

## Suggested points for the reviewer (not applied)
1. **Colon spacing.** In the plain-text part the call-to-action reads `Confirmer l’adresse:`; French typography expects a space before the colon (`Confirmer l’adresse :`, ideally a no-break space).
2. **`account.reset` note.** "Choisir un nouveau mot de passe déconnecte les autres sessions." has an infinitive as the subject. Suggested: "Le choix d’un nouveau mot de passe déconnecte les autres sessions."
3. **Dates (affects English and French).** `docs.js` passes `expires` to the templates as an ISO timestamp (`new Date(signExp).toISOString()`), and `email-templates.js` prints it as is, so a real invitation says "expires on 2026-12-17T00:00:00.000Z" / « expire le 2026-12-17T00:00:00.000Z ». Proposed: format as a calendar date in the mail language ("17 December 2026" / « 17 décembre 2026 »). Not changed in Phase G (wording/format decision; existing tests assert current output). Status: NOT STARTED.
4. **Terminology.** The templates mix « document » and « accord », and « e-mail ». Pick one term per concept to match the site (`site/i18n/fr.js`).
5. **Tone.** Tutoiement is not used anywhere (vouvoiement); confirm that is the intended brand voice.
6. **Subjects.** Short forms such as « Ouvert : », « Signé : », « Refusé : » are terse; confirm.

## Rendered French emails (current wording)

### `account.verify`

Objet : Confirmez votre adresse e-mail SignedChange

```
Confirmez votre adresse e-mail

Confirmez cette adresse pour terminer la création de votre compte SignedChange.

Confirmer l’adresse:
<lien>

Ce lien expire dans 24 heures et ne fonctionne qu’une fois. Si vous n’avez pas créé de compte, ignorez cet e-mail.

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce que cette adresse a servi à créer un compte SignedChange.

```

### `account.reset`

Objet : Réinitialisez votre mot de passe SignedChange

```
Réinitialisez votre mot de passe

Quelqu’un a demandé la réinitialisation du mot de passe de ce compte SignedChange.

Choisir un nouveau mot de passe:
<lien>

Ce lien expire dans 1 heure et ne fonctionne qu’une fois. Choisir un nouveau mot de passe déconnecte les autres sessions. Si vous n’êtes pas à l’origine de cette demande, ignorez cet e-mail ; votre mot de passe reste inchangé.

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce qu’une réinitialisation du mot de passe a été demandée pour cette adresse.

```

### `account.password-changed`

Objet : Votre mot de passe SignedChange a été modifié

```
Mot de passe modifié

Le mot de passe de votre compte SignedChange vient d’être modifié et les autres sessions ont été déconnectées.

Ouvrir SignedChange:
<lien>

Si vous n’êtes pas à l’origine de ce changement, réinitialisez votre mot de passe maintenant et répondez à cet e-mail.

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Avis de sécurité pour votre compte SignedChange.

```

### `invite.sign`

Objet : À signer : [Titre]

```
Un document vous attend pour relecture et signature

[Expéditeur] vous demande de relire et de signer « [Titre] » sur SignedChange.

Aucun compte n’est nécessaire. Le lien n’ouvre que cet accord ; il n’ouvre pas le compte de l’expéditeur. Le texte de l’accord se trouve sur la page, pas dans cet e-mail.

Relire et signer:
<lien>

Ce lien privé ne fonctionne que pour cet accord et expire le 2026-12-17T00:00:00Z. Ne le transférez pas.

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce que [Expéditeur] a indiqué cette adresse pour l’autre partie.

```

### `invite.reminder`

Objet : Rappel : merci de signer [Titre]

```
Un document vous attend toujours

[Expéditeur] attend toujours votre signature sur « [Titre] ».

Aucun compte n’est nécessaire.

Relire et signer:
<lien>

Ce lien privé expire le 2026-12-17T00:00:00Z. Ne le transférez pas.

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce que [Expéditeur] vous a déjà envoyé un lien de signature.

```

### `doc.viewed`

Objet : Ouvert : [Titre]

```
Votre document a été ouvert

[Destinataire] a ouvert « [Titre] ».

Ouvrir SignedChange:
<lien>

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce que vous avez envoyé ce document avec SignedChange.

```

### `doc.signed`

Objet : Signé : [Titre]

```
Votre document a été signé

[Destinataire] a signé « [Titre] ».

Ouvrir SignedChange:
<lien>

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce que vous avez envoyé ce document avec SignedChange.

```

### `doc.declined`

Objet : Refusé : [Titre]

```
Votre document a été refusé

[Destinataire] a refusé « [Titre] ». Vous pouvez envoyer une version révisée.

Ouvrir SignedChange:
<lien>

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce que vous avez envoyé ce document avec SignedChange.

```

### `doc.counterproposal`

Objet : Modification proposée : [Titre]

```
Une modification a été proposée

[Destinataire] a proposé une nouvelle version de « [Titre] ». Relisez-la et approuvez-la avant qu’elle puisse être signée.

Relire la modification:
<lien>

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce que vous avez envoyé ce document avec SignedChange.

```

### `doc.completed`

Objet : Terminé : [Titre]

```
Accord terminé

« [Titre] » a été signé par les deux parties.

Voir l’accord signé:
<lien>

Gardez ce lien privé. Il ouvre une copie en lecture seule.

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce que vous êtes partie à cet accord.

```

### `doc.cancelled`

Objet : Annulé : [Titre]

```
L’expéditeur a annulé ce document

[Expéditeur] a annulé « [Titre] ». Le lien de signature ne fonctionne plus. Vous n’avez rien d’autre à faire.

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce que vous avez été invité à signer ce document.

```

### `doc.expiring`

Objet : Expire bientôt : [Titre]

```
Un lien de signature expire bientôt

Le lien de signature de « [Titre] » expire le 2026-12-17T00:00:00Z et le document n’a pas encore été signé.

Ouvrir SignedChange:
<lien>

--
SignedChange · <lien>
Des questions ? Répondez ou écrivez à support@signedchange.com
Vous recevez ce message parce que vous avez envoyé ce document avec SignedChange.

```

