"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../app/lib/firebase";
import { useAuth } from "../app/lib/auth";

export const LANGUAGE_EN = "en";
export const LANGUAGE_IT = "it";
const LANGUAGE_STORAGE_KEY = "dishlist-language";
const LANGUAGE_EXPLICIT_STORAGE_KEY = "dishlist-language-explicit";
const DARK_MODE_STORAGE_KEY = "dishlist-dark-mode";
const TEXT_ATTRIBUTES = ["placeholder", "aria-label", "title", "value"];
const textNodeOriginals = new WeakMap();
const elementAttrOriginals = new WeakMap();

function isNumericLikeText(value) {
  return /^[\s0-9.,:+\-/%()]*$/.test(String(value ?? ""));
}

const translations = {
  en: {
    // Keys that need a different English label than the key itself.
    "Following (button)": "Following",
    // Italian strings written directly in the code: English versions.
    "Salva in": "Save to",
    "Salvato": "Saved",
    "Salta": "Skip",
    "Aggiungi": "Add",
    "Lo sto mangiando": "I'm eating it",
    "Aggiungi ingrediente": "Add ingredient",
    "Gestisci dishlists": "Manage dishlists",
    "Metti in lista della spesa": "Add to shopping list",
    "Aggiunto alla lista della spesa": "Added to shopping list",
    "Lista spesa non aggiornata": "Shopping list not updated",
    "Aggiungi alla lista della spesa": "Add to shopping list",
    "Scegli una categoria ristorante": "Choose a restaurant category",
    "Categoria ristorante": "Restaurant category",
    "Scegline una": "Pick one",
    "Aggiungi la tua risposta": "Add your answer",
    "Scrivi la tua risposta": "Write your answer",
    "Cerca un ristorante o scrivi la tua risposta": "Search a restaurant or write your answer",
    "Nessuna sessione registrata.": "No sessions recorded.",
    "Seleziona un utente.": "Select a user.",
    "Trascina per spostarla. Pizzica con due dita per ingrandire.": "Drag to move it. Pinch with two fingers to zoom.",
    "Ho pulito la cache dell'app. Riprova ora.": "I cleared the app cache. Try again now.",
    "Casa": "Home",
    "Ristorante": "Restaurant",
    "Ricetta": "Recipe",
    "Ingredienti": "Ingredients",
    "Svuota": "Clear",
    "Rimosso": "Removed",
    "voti": "votes",
    "Il nome del piatto è obbligatorio": "Dish name is required",
    "Sei sicuro di non voler caricare una foto?": "Are you sure you don't want to add a photo?",
    "carica foto": "add photo",
    "si": "yes",
    "carica": "upload",
    "Modalita fissata": "Mode fixed",
    "Fissa una modalita": "Fix a mode",
  },
  it: {
    "Save failed": "Salvataggio non riuscito",
    "Filters": "Filtri",
    "Added to DishList": "Aggiunto alla DishList",
    "Please sign in to save dishes.": "Accedi per salvare i piatti.",
    "Could not open current photo": "Impossibile aprire la foto",
    "You can only edit your own uploaded dishes.": "Puoi modificare solo i piatti che hai caricato.",
    "Dish name is required.": "Il nome del piatto è obbligatorio.",
    "Dish updated": "Piatto aggiornato",
    "Update failed": "Aggiornamento non riuscito",
    "Dish deleted": "Piatto eliminato",
    "Failed to delete dish.": "Impossibile eliminare il piatto.",
    "Please sign in to share.": "Accedi per condividere.",
    "Please sign in": "Accedi",
    "Loading dish": "Caricamento piatto",
    "Please sign in to comment.": "Accedi per commentare.",
    "Loading leaderboard...": "Caricamento classifica...",
    "Leaderboard not found.": "Classifica non trovata.",
    "No dishes found": "Nessun piatto trovato",
    "Search": "Cerca",
    "IN TREND": "DI TENDENZA",
    "No restaurants pinned yet": "Ancora nessun ristorante sulla mappa",
    "Restaurant-mode dishes with a selected place will show up here.": "Qui compariranno i piatti di ristoranti con un luogo selezionato.",
    "Weekly streak": "Serie settimanale",
    "Removed from DishList": "Rimosso dalla DishList",
    "Removed from To Try": "Rimosso da Da provare",
    "Profile updated": "Profilo aggiornato",
    "Your account has been deleted.": "Il tuo account è stato eliminato.",
    "Removed from profile": "Rimosso dal profilo",
    "Removed from dishlist": "Rimosso dalla dishlist",
    "Dishlist created": "Dishlist creata",
    "Dishlist creation failed": "Creazione dishlist non riuscita",
    "Dishlist deletion failed": "Eliminazione dishlist non riuscita",
    "Dishlist deleted": "Dishlist eliminata",
    "Dishlist rename failed": "Rinomina dishlist non riuscita",
    "Dishlist renamed": "Dishlist rinominata",
    "Loading profile": "Caricamento profilo",
    "Recipe ingredients": "Ingredienti della ricetta",
    "Recipe method": "Procedimento della ricetta",
    "Claude version": "Versione Claude",
    "Add a short bio": "Aggiungi una breve bio",
    "No takes yet.": "Ancora nessuna risposta.",
    "Add": "Aggiungi",
    "Added to Story": "Aggiunto alla storia",
    "Search dishes or tags...": "Cerca piatti o tag...",
    "Log in first": "Prima accedi",
    "Loading people": "Caricamento persone",
    "Add ingredient": "Aggiungi ingrediente",
    "Searching...": "Ricerca...",
    "Action failed": "Azione non riuscita",
    "Add a Dish": "Aggiungi un piatto",
    "Remove saved dish": "Rimuovi piatto salvato",
    "No results": "Nessun risultato",
    "Red": "Rosso",
    "Orange": "Arancione",
    "Yellow": "Giallo",
    "Blue": "Blu",
    "Pink": "Rosa",
    feed: "Feed",
    mappa: "Mappa",
    explore: "Esplora",
    upload: "Carica",
    people: "Persone",
    "person count": "persona",
    "people count": "persone",
    People: "Persone",
    profile: "Profilo",
    "Edit Profile": "Modifica profilo",
    "Log Out": "Esci",
    "Delete Account": "Elimina account",
    Settings: "Impostazioni",
    Activity: "Attività",
    Notifications: "Notifiche",
    Permissions: "Permessi",
    Location: "Posizione",
    "Haptic feedback": "Feedback aptico",
    "Directs, comments, and new dishes": "Messaggi, commenti e nuovi piatti",
    "Center maps around you": "Centra le mappe sulla tua posizione",
    "Small taps while using the app": "Leggere vibrazioni mentre usi l'app",
    "Use a dark theme across the app": "Usa il tema scuro in tutta l'app",
    "Compact cards": "Card compatte",
    "Square image with details": "Immagine quadrata con dettagli",
    "Colored cards": "Card colorate",
    "Red or yellow card backgrounds": "Sfondo rosso o giallo per le card",
    "Following (button)": "Segui già",
    "Sync contacts": "Sincronizza contatti",
    "See all": "Vedi tutti",
    Sync: "Sincronizza",
    Results: "Risultati",
    "No photo": "Nessuna foto",
    Map: "Mappa",
    "Syncing...": "Sincronizzazione...",
    "Turn on notifications": "Attiva le notifiche",
    "Directs, comments, and new dishes when they matter.": "Direct, commenti e nuovi piatti quando contano.",
    "If you have not already, update the app first.": "Se non l'hai già fatto, aggiorna prima l'app.",
    "Turn on": "Attiva",
    "Not now": "Non ora",
    "Updates from your DishList": "Aggiornamenti dalla tua DishList",
    "Loading updates...": "Caricamento aggiornamenti...",
    "No updates yet": "Ancora nessun aggiornamento",
    recently: "di recente",
    "started following you": "ha iniziato a seguirti",
    "posted a new dish": "ha pubblicato un nuovo piatto",
    "commented on your dish": "ha commentato un tuo piatto",
    "commented on your story": "ha commentato una tua storia",
    "saved your dish": "ha salvato un tuo piatto",
    "liked your dish": "ha messo like a un tuo piatto",
    Leaderboard: "Leaderboard",
    Takes: "Takes",
    "Leaderboard question": "Domanda leaderboard",
    "Your answer": "La tua risposta",
    Answer: "Risposta",
    Vote: "Vota",
    Voted: "Votato",
    Votes: "Voti",
    "No votes yet": "Nessun voto",
    "Question manager": "Gestione domande",
    "Create the questions shown in Explore.": "Crea le domande mostrate in Esplora.",
    "Admin password": "Password admin",
    Question: "Domanda",
    Label: "Etichetta",
    Open: "Apri",
    Close: "Chiudi",
    "Add dish": "Aggiungi piatto",
    "Add dishes": "Aggiungi piatti",
    "Dishes added": "Piatti aggiunti",
    "New Dishlist": "Nuova dishlist",
    "Name it": "Dai un nome",
    "Popular names": "Nomi popolari",
    Next: "Avanti",
    Create: "Crea",
    "Creating...": "Creazione...",
    "Search your dishes": "Cerca nei tuoi piatti",
    "No matching dishes.": "Nessun piatto trovato.",
    "Search results": "Risultati ricerca",
    "Just swiped": "Salvato",
    Salvato: "Salvato",
    "Scegli dishlist": "Scegli dishlist",
    "Loading dishlists...": "Caricamento dishlists...",
    "No dishlists yet.": "Nessuna dishlist.",
    "selected singular": "selezionato",
    "selected plural": "selezionati",
    "Lo sto mangiando": "Lo sto mangiando",
    "Publish to stories too": "Pubblica anche nelle storie",
    "Publish question": "Pubblica domanda",
    "Update question": "Aggiorna domanda",
    "Load my questions": "Carica le mie domande",
    "Edit existing questions": "Modifica domande esistenti",
    Refresh: "Aggiorna",
    Editing: "In modifica",
    "Tap to edit": "Tocca per modificare",
    "No questions yet": "Nessuna domanda",
    "Create new question": "Crea nuova domanda",
    "Question deleted": "Domanda eliminata",
    "Could not delete question": "Impossibile eliminare la domanda",
    "Enter the admin password to manage leaderboard questions.": "Inserisci la password admin per gestire le domande leaderboard.",
    "Publishing...": "Pubblicazione...",
    "Wrong password": "Password errata",
    "Write a question": "Scrivi una domanda",
    "Leaderboard question published": "Domanda leaderboard pubblicata",
    "Leaderboard question updated": "Domanda leaderboard aggiornata",
    "Could not publish question": "Impossibile pubblicare la domanda",
    "Swipe between leaderboard questions": "Scorri tra le domande leaderboard",
    "Dove vuoi mangiare?": "Dove vuoi mangiare?",
    Account: "Account",
    "Log in required": "Accesso richiesto",
    "Create account": "Crea account",
    "Create your profile to save dishes and keep your DishList.": "Crea il tuo profilo per salvare piatti e tenere la tua DishList.",
    "Sign in to save dishes and open your profile.": "Accedi per salvare piatti e aprire il tuo profilo.",
    "Back to log in": "Torna al login",
    Email: "Email",
    Password: "Password",
    "Log in": "Accedi",
    "Continue with Apple": "Continua con Apple",
    "Continue with Google": "Continua con Google",
    "Email and password are required.": "Email e password sono obbligatorie.",
    "Display name, email and password are required.": "Nome, email e password sono obbligatori.",
    "That display name is already taken.": "Quel nome profilo \u00e8 gi\u00e0 in uso.",
    "Login failed.": "Accesso non riuscito.",
    "Create account failed.": "Creazione account non riuscita.",
    "Apple sign-in failed.": "Accesso con Apple non riuscito.",
    "Google sign-in failed.": "Accesso con Google non riuscito.",
    Appearance: "Aspetto",
    "Representative tags": "Tag rappresentativi",
    "Choose up to 3 tags for your profile. Leave empty to use your most common dish tags.": "Scegli fino a 3 tag per il profilo. Lascia vuoto per usare quelli più presenti nei tuoi piatti.",
    "Use automatic tags": "Usa tag automatici",
    "Save tags": "Salva tag",
    "Tags saved": "Tag salvati",
    "Could not update tags": "Impossibile aggiornare i tag",
    "Saving...": "Salvataggio...",
    "Dish preview": "Anteprima piatto",
    "Dishlist cover": "Copertina dishlist",
    "Cover image": "Immagine copertina",
    "Choose a dishlist cover": "Scegli una copertina",
    "No description": "Nessuna descrizione",
    "Light mode": "Modalità chiara",
    "Card colorate": "Card colorate",
    "Sfondo rosso o giallo per le card": "Sfondo rosso o giallo per le card",
    "Save profile": "Salva profilo",
    "Display name": "Nome",
    "Profile picture": "Foto profilo",
    "Change photo": "Cambia foto",
    "Update your name, photo and bio.": "Aggiorna nome, foto e bio.",
    Language: "Lingua",
    "Dark mode": "Modalità scura",
    English: "Inglese",
    Italian: "Italiano",
    followers: "follower",
    following: "seguiti",
    uploaded: "caricati",
    Uploaded: "Caricati",
    dishes: "piatti",
    Shuffle: "Shuffle",
    "My Profile": "Il mio profilo",
    "User Profile": "Profilo utente",
    "No users found.": "Nessun utente trovato.",
    "Search users...": "Cerca utenti...",
    Follow: "Segui",
    Unfollow: "Non seguire",
    Followers: "Follower",
    Following: "Seguiti",
    "No dishes to shuffle.": "Nessun piatto da mischiare.",
    "No dishes here.": "Nessun piatto qui.",
    "No matching dishes.": "Nessun piatto trovato.",
    "Search dishes": "Cerca piatti",
    "Search dishes or filters": "Cerca piatti o filtri",
    "Search dishes...": "Cerca piatti...",
    "Top picks": "Preferiti",
    Favorites: "I tuoi classici",
    "Your Classics": "Classici",
    "To Try": "Da provare",
    "All dishes": "Tutti",
    Dishes: "Piatti",
    Directs: "Messaggi",
    "Sign in to view directs": "Accedi per vedere i messaggi",
    "Sign in to message": "Accedi per scrivere",
    "No conversations yet.": "Ancora nessuna conversazione.",
    "Shared a dish": "Ha condiviso un piatto",
    "Message...": "Messaggio...",
    Chat: "Chat",
    Online: "Online",
    Active: "Attivo",
    "Active recently": "Attivo di recente",
    Sent: "Inviato",
    Read: "Letto",
    "Profile options": "Opzioni profilo",
    "World map": "Mappa mondiale",
    "Restaurants map": "Mappa ristoranti",
    Mappa: "Mappa",
    Restaurants: "Ristoranti",
    Recipes: "Ricette",
    Calendar: "Calendario",
    Days: "giorni",
    "Restaurant map": "Mappa ristoranti",
    "Shopping list": "Lista della spesa",
    "Open map": "Apri mappa",
    "Meal calendar": "Calendario pasti",
    "Open calendar": "Apri calendario",
    "What you ate": "Cosa hai mangiato",
    "Story meals will show up here.": "Qui appariranno i piatti pubblicati nelle storie.",
    "No story meals that day.": "Nessun piatto in storia quel giorno.",
    "Calendar only": "Solo calendario",
    "Write what you ate": "Scrivi cosa hai mangiato",
    "Add to calendar": "Aggiungi al calendario",
    "Save to calendar": "Salva nel calendario",
    "What did you eat?": "Cosa hai mangiato?",
    "This will not post a story.": "Non verrà pubblicato nelle storie.",
    "No calendar entries that day.": "Nessun elemento quel giorno.",
    "Add today": "Aggiungi oggi",
    "Something went wrong": "Qualcosa è andato storto",
    "Most Saved": "Più salvati",
    "Trending Now": "Di tendenza ora",
    "Loading map": "Caricamento mappa",
    "For you": "Per te",
    "for you": "Per te",
    "For You": "Per te",
    "Show all": "Mostra tutti",
    "show all": "Mostra tutti",
    "Showing home dishes": "Stai vedendo i piatti Home",
    "Showing restaurant dishes": "Stai vedendo i piatti Ristorante",
    "Eat in": "A casa",
    "Eat out": "Al ristorante",
    "Load more": "Carica altri",
    Dish: "Piatto",
    dish: "piatto",
    restaurant: "ristorante",
    Recipe: "Ricetta",
    recipe: "ricetta",
    saves: "salvato",
    "saves:": "salvato:",
    Saves: "Salvato",
    "Saves:": "Salvato:",
    saved: "salvato",
    Saved: "Salvato",
    "Be the first to comment": "Commenta",
    "Share Dish": "Condividi piatto",
    Loading: "Caricamento",
    "Loading...": "Caricamento...",
    "Send dish": "Invia piatto",
    "Add to a DishList": "Aggiungi a una DishList",
    Home: "Casa",
    Restaurant: "Ristorante",
    "Recipe to cook at home": "Ricetta da cucinare a casa",
    "Suggestion to eat out": "Idea per mangiare fuori",
    "Add a photo or video": "Aggiungi una foto o un video",
    "Add media": "Aggiungi media",
    "Change media": "Cambia media",
    "Photo library": "Libreria foto",
    "Pick a photo or video": "Scegli una foto o un video",
    "Take photo": "Scatta foto",
    "Open the camera": "Apri la fotocamera",
    "Crop current photo": "Ritaglia foto attuale",
    "Reframe the existing image": "Reinquadra l'immagine esistente",
    Cancel: "Annulla",
    Optional: "Facoltativo",
    Tags: "Tag",
    "Ingredients and recipe": "Ingredienti e ricetta",
    "Add a dish": "Aggiungi un piatto",
    "Create dish": "Carica",
    "Upload dish": "Carica",
    "Public dish": "Piatto pubblico",
    "Visible in feed": "Visibile nel feed",
    "Hidden from feed": "Nascosto dal feed",
    "Post a new dish to your DishList.": "Pubblica un nuovo piatto nella tua DishList.",
    "Find dish": "Cerca",
    "See if it already exists.": "Guarda se esiste gi\u00e0.",
    "Dish mode": "Modalit\u00e0 piatto",
    "Show dishes from": "Mostra piatti da",
    DishList: "DishList",
    "Got a few in mind?": "Hai gi\u00e0 qualche idea?",
    "Swipe on the feed": "Scorri nel feed",
    "Save your first 3 dishes": "Salva i tuoi primi 3 piatti",
    "Start by adding three dishes you already know you want in your DishList.": "Inizia aggiungendo tre piatti che sai gi\u00e0 di volere nella tua DishList.",
    "Start swiping right away. After your third save, we ask you to create the profile.": "Inizia subito a scorrere. Dopo il terzo salvataggio ti chiediamo di creare il profilo.",
    "Add up to three dishes to your DishList. We'll ask you to create an account after the third.": "Aggiungi fino a tre piatti alla tua DishList. Dopo il terzo ti chiederemo di creare un account.",
    Steps: "Passi",
    "Dish 1": "Piatto 1",
    "Dish 2": "Piatto 2",
    "Dish 3": "Piatto 3",
    "Tags you can explore": "Tag da esplorare",
    "Skip for now": "Salta per ora",
    "Name a dish": "Dai un nome al piatto",
    "Enter all 3 dishes.": "Inserisci tutti e 3 i piatti.",
    "Enter a dish name.": "Inserisci il nome di un piatto.",
    "Enter DishList": "Entra in DishList",
    of: "di",
    "You can add an image later.": "Puoi aggiungere un'immagine dopo.",
    "Some ideas": "Qualche idea",
    "No ideas yet.": "Ancora nessuna idea.",
    "Loading views...": "Caricamento visualizzazioni...",
    "Story views": "Visualizzazioni storia",
    "Seen by": "Vista da",
    "Close story views": "Chiudi visualizzazioni storia",
    "Nobody has viewed this story yet.": "Nessuno ha ancora visto questa storia.",
    User: "Utente",
    "Just now": "Ora",
    Story: "Storia",
    "Be the first to comment": "Commenta per primo",
    More: "Altro",
    Comments: "Commenti",
    "No comments yet": "Nessun commento ancora",
    Comments: "Commenti",
    "Recipe comments": "Commenti ricetta",
    "Comment on the recipe": "Commenta la ricetta",
    "Story comments": "Commenti storia",
    "Start the conversation.": "Inizia la conversazione.",
    Link: "Link",
    Ingredients: "Ingredienti",
    Method: "Procedimento",
    "This dish has no recipe.": "Questo piatto non ha una ricetta.",
    "Loading restaurant search...": "Caricamento ricerca ristorante...",
    Searching: "Ricerca in corso...",
    "Loading restaurant details...": "Caricamento dettagli ristorante...",
    or: "oppure",
    Dishlists: "DishList",
    "Select tags": "Seleziona tag",
    "Pick a dishlist first": "Scegli prima una dishlist",
    "Send this dish?": "Inviare questo piatto?",
    "Delete message?": "Eliminare il messaggio?",
    "This removes the message you sent from the chat.": "Questo rimuove il messaggio che hai inviato dalla chat.",
    "Name and cover": "Nome e copertina",
    "Change photo": "Cambia foto",
    "Description and tags": "Descrizione e tag",
    "Review changes": "Rivedi modifiche",
    "Sign in to see the people you follow.": "Accedi per vedere le persone che segui.",
    "No dishes from followed accounts yet.": "Ancora nessun piatto dagli account che segui.",
    "Hide tags": "Nascondi tag",
    "Your playlist, for dishes": "La tua playlist, per i piatti",
    "Save what you crave.": "Salva quello che ti va.",
    Feed: "Feed",
    Stories: "Storie",
    "Why it works": "Perch\u00e9 funziona",
    Explore: "Esplora",
    "Add New Dish": "Aggiungi nuovo piatto",
    "Edit profile": "Modifica profilo",
    "Update your name, photo and bio.": "Aggiorna nome, foto e bio.",
    "Display name": "Nome profilo",
    "Profile picture": "Foto profilo",
    Bio: "Bio",
    "Delete account": "Elimina account",
    "Confirm your password": "Conferma la tua password",
    "Your DishLists": "Le tue DishList",
    "Create dishlist": "Crea dishlist",
    Dishlists: "Dishlist",
    "Your DishLists": "Le tue DishList",
    "Rename Dishlist": "Rinomina dishlist",
    "Delete Dishlist": "Elimina dishlist",
    "This removes the dishlist itself, but keeps the dishes in your profile.": "Elimina la dishlist, ma lascia i piatti nel tuo profilo.",
    Edit: "Modifica",
    "Edit the list name": "Modifica il nome della lista",
    "Dishlist name": "Nome dishlist",
    "Choose dishlists": "Scegli dishlist",
    "Save dish": "Salva piatto",
    "Add To": "Aggiungi a",
    Rating: "Valutazione",
    "Dish actions": "Azioni piatto",
    "Add to story": "Lo sto mangiando",
    "Confirm story": "Conferma storia",
    "Edit dish": "Modifica piatto",
    "Manage dishlists": "Gestisci DishList",
    "Move to DishList": "Sposta in DishList",
    Remove: "Rimuovi",
    Delete: "Elimina",
    "Remove Dish": "Rimuovi piatto",
    "Choose how to remove it": "Scegli come rimuoverlo",
    "Remove from": "Rimuovi da",
    only: "soltanto",
    "Remove it from Your Classics only": "Rimuovilo solo da I tuoi classici",
    "Remove from profile completely": "Rimuovi completamente dal profilo",
    "Delete it from your saved lists and profile": "Eliminalo dalle liste salvate e dal profilo",
    "Choose an existing dish to share.": "Scegli un piatto esistente da condividere.",
    "Pick an existing dish for your story.": "Scegli un piatto esistente per la tua storia.",
    "Pick from your uploaded dishes or Your Classics.": "Scegli dai tuoi piatti caricati o dai tuoi classici.",
    "Post directly to your story.": "Pubblica direttamente nella tua storia.",
    "Share it instantly to your story.": "Condividilo subito nella tua storia.",
    "Search restaurant": "Cerca ristorante",
    "Restaurant (optional)": "Ristorante (facoltativo)",
    "Restaurant selected": "Ristorante selezionato",
    "Clear restaurant": "Cancella ristorante",
    "Search people...": "Cerca persone...",
    Close: "Chiudi",
    close: "chiudi",
    Clear: "Cancella",
    clear: "cancella",
    Done: "Fatto",
    done: "fatto",
    "Open profile": "Apri profilo",
    "Open dish": "Apri piatto",
    "Open dish card": "Apri scheda piatto",
    "Saved By": "Salvato da",
    "No saves yet.": "Ancora nessun salvataggio.",
    "Story pushes": "Condivisioni in storia",
    comments: "commenti",
    "Start the conversation.": "Inizia la conversazione.",
    Reply: "Rispondi",
    "Replying to": "Risposta a",
    "Write a reply...": "Scrivi una risposta...",
    "Write a comment...": "Scrivi un commento...",
    "Loading comments...": "Caricamento commenti...",
    "Search people...": "Cerca persone...",
    "No users found.": "Nessun utente trovato.",
    "No story pushes yet": "Ancora nessuna condivisione in storia",
    "Searching people...": "Ricerca persone...",
    "Loading dishes": "Caricamento piatti",
    "No tag filters selected": "Nessun filtro tag selezionato",
    "Add filters": "Aggiungi filtri",
    "Search dishes or tags": "Cerca piatti o tag",
    "Search where you ate it": "Cerca dove l'hai mangiato",
    "What are you eating": "Cosa stai mangiando",
    "What are you eating?": "Cosa stai mangiando?",
    "A shared map of restaurants people have linked to their dishes, with the meals posted from each place.": "Una mappa condivisa dei ristoranti collegati ai piatti pubblicati dalle persone.",
    "Profile map": "Mappa profilo",
    "Restaurants you've pinned": "Ristoranti che hai salvato",
    "Restaurant dishes with a selected place will show up here.": "Qui appariranno i piatti ristorante con un luogo selezionato.",
    Back: "Indietro",
    Save: "Salva",
    "Choose dishlists": "Scegli dishlist",
    "Add To": "Aggiungi a",
    "No restaurant dishes yet": "Ancora nessun piatto ristorante",
    "Nothing pinned here yet.": "Qui non c'\u00e8 ancora niente.",
    "Search restaurant": "Cerca ristorante",
    "Pinned restaurant": "Ristorante salvato",
    "Map unavailable": "Mappa non disponibile",
    "Google Maps could not be loaded right now.": "Google Maps non pu\u00f2 essere caricato ora.",
    "Open all dishlists": "Apri tutte le dishlist",
    "Open profile map": "Apri mappa profilo",
    "Open your stories": "Apri le tue storie",
    "Add story": "Aggiungi storia",
    "Open user stories": "Apri storie utente",
    "Dish name": "Nome del piatto",
    Description: "Descrizione",
    "Dish link": "Link del piatto",
    "Add link": "Aggiungi link",
    "Tag a user": "Tagga un utente",
    "Search by name": "Cerca per nome",
    "Tag a user (optional)": "Tagga un utente (facoltativo)",
    Ingredients: "Ingredienti",
    Method: "Procedimento",
    "Review and publish": "Rivedi e pubblica",
    "Review and upload": "Rivedi e carica",
    "Untitled dish": "Piatto senza titolo",
    "Publish story": "Pubblica storia",
    "Upload dish": "Carica",
    "Publishing...": "Pubblicazione...",
    "Uploading...": "Caricamento...",
    "Previous step": "Passo precedente",
    Continue: "Continua",
    "Story title and cover": "Titolo e copertina della storia",
    "Story details and tags": "Dettagli e tag della storia",
    "Ingredients": "Ingredienti",
    "Method": "Procedimento",
    "Dish name is required": "Il nome del piatto \u00e8 obbligatorio",
    "Restaurant is required": "Il ristorante \u00e8 obbligatorio",
    "Story published": "Storia pubblicata",
    "Dish uploaded": "Piatto caricato",
    "Story failed": "Storia non riuscita",
    "Upload failed": "Caricamento non riuscito",
    "Loading upload": "Caricamento upload",
    "Loading map...": "Caricamento mappa...",
    fit: "fit",
    "high protein": "high protein",
    veg: "veg",
    vegan: "vegano",
    light: "light",
    easy: "facile",
    quick: "veloce",
    fancy: "ricercato",
    comfort: "comfort",
    "carb heavy": "ricco di carboidrati",
    "low carb": "pochi carboidrati",
    spicy: "piccante",
    "late night": "tarda notte",
    cheat: "sgarro",
    budget: "economico",
    premium: "premium",
    summer: "estate",
    winter: "inverno",
    gourmet: "gourmet",
    "date night": "date night",
    pasta: "pasta",
    italian: "italiano",
    ethnic: "etnico",
    seafood: "pesce",
    aesthetic: "aesthetic",
    fresh: "fresco",
    asian: "asiatico",
    fried: "fritto",
    delivery: "delivery",
    dessert: "dolce",
    american: "americano",
    rice: "riso",
    "fast food": "fast food",
  },
};

function translateString(value, language) {
  if (language === LANGUAGE_EN) {
    const rawEn = String(value ?? "");
    const enTranslated = translations.en[rawEn.trim()];
    if (!enTranslated) return value;
    const leadingEn = rawEn.match(/^\s*/)?.[0] || "";
    const trailingEn = rawEn.match(/\s*$/)?.[0] || "";
    return `${leadingEn}${enTranslated}${trailingEn}`;
  }
  const raw = String(value ?? "");
  const trimmed = raw.trim();
  if (!trimmed) return raw;
  const translated = translations[language]?.[trimmed];
  if (!translated) return raw;
  const leading = raw.match(/^\s*/)?.[0] || "";
  const trailing = raw.match(/\s*$/)?.[0] || "";
  return `${leading}${translated}${trailing}`;
}

function applyTranslationsToDocument(language) {
  if (typeof document === "undefined") return () => {};

  const translateNode = (node) => {
    if (!node) return;
    const parentTag = node.parentElement?.tagName;
    if (parentTag === "SCRIPT" || parentTag === "STYLE") return;
    if (node.parentElement?.closest?.("[data-no-translate='true']")) return;
    const currentValue = node.nodeValue;
    if (isNumericLikeText(currentValue)) return;
    const hadOriginal = textNodeOriginals.has(node);
    const storedOriginal = hadOriginal ? textNodeOriginals.get(node) : currentValue;
    const translatedStoredOriginal = translateString(storedOriginal, language);
    const original =
      hadOriginal && currentValue !== translatedStoredOriginal
        ? currentValue
        : storedOriginal;
    if (!hadOriginal || original !== storedOriginal) {
      textNodeOriginals.set(node, original);
    }
    const nextValue = translateString(original, language);
    if (node.nodeValue !== nextValue) {
      node.nodeValue = nextValue;
    }
  };

  const translateElementAttrs = (element) => {
    if (!element) return;
    const tagName = element.tagName;
    if (tagName === "SCRIPT" || tagName === "STYLE") return;
    if (element.closest?.("[data-no-translate='true']")) return;
    const attrStore = elementAttrOriginals.get(element) || {};
    TEXT_ATTRIBUTES.forEach((attr) => {
      if (!element.hasAttribute?.(attr)) return;
      const currentValue = element.getAttribute(attr);
      if (isNumericLikeText(currentValue)) return;
      const hadOriginal = attr in attrStore;
      const storedOriginal = hadOriginal ? attrStore[attr] : currentValue;
      const translatedStoredOriginal = translateString(storedOriginal, language);
      const original =
        hadOriginal && currentValue !== translatedStoredOriginal
          ? currentValue
          : storedOriginal;
      attrStore[attr] = original;
      const nextValue = translateString(original, language);
      if (element.getAttribute(attr) !== nextValue) {
        element.setAttribute(attr, nextValue);
      }
    });
    elementAttrOriginals.set(element, attrStore);
  };

  const walk = (root) => {
    if (!root) return;
    if (root.nodeType === Node.TEXT_NODE) {
      translateNode(root);
      return;
    }
    if (root.nodeType === Node.ELEMENT_NODE) {
      translateElementAttrs(root);
    }
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let current = walker.currentNode;
    while (current) {
      if (current.nodeType === Node.TEXT_NODE) translateNode(current);
      if (current.nodeType === Node.ELEMENT_NODE) translateElementAttrs(current);
      current = walker.nextNode();
    }
  };

  walk(document.body);
  const observer = new MutationObserver((mutations) => {
    mutations.forEach((mutation) => {
      if (mutation.type === "characterData") {
        translateNode(mutation.target);
      } else if (mutation.type === "childList") {
        mutation.addedNodes.forEach((node) => walk(node));
      } else if (mutation.type === "attributes" && mutation.target.nodeType === Node.ELEMENT_NODE) {
        translateElementAttrs(mutation.target);
      }
    });
  });
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: TEXT_ATTRIBUTES,
  });
  return () => observer.disconnect();
}

const LanguageContext = createContext({
  language: LANGUAGE_IT,
  setLanguage: () => {},
  darkMode: false,
  setDarkMode: () => {},
  t: (value) => value,
});

export function LanguageProvider({ children }) {
  const { user } = useAuth();
  const [language, setLanguageState] = useState(LANGUAGE_IT);
  const [darkMode, setDarkModeState] = useState(true);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const stored = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    const explicit = window.localStorage.getItem(LANGUAGE_EXPLICIT_STORAGE_KEY) === "1";
    if (explicit && (stored === LANGUAGE_EN || stored === LANGUAGE_IT)) {
      setLanguageState(stored);
    } else {
      setLanguageState(LANGUAGE_IT);
    }
    setDarkModeState(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    if (!user?.uid) return undefined;

    (async () => {
      try {
        const snap = await getDoc(doc(db, "users", user.uid));
        const data = snap.exists() ? snap.data() : {};
        const remoteLanguage = data?.language || "";
        if (!cancelled && data?.languagePreferenceSet === true && (remoteLanguage === LANGUAGE_EN || remoteLanguage === LANGUAGE_IT)) {
          setLanguageState((prev) => {
            const stored = typeof window !== "undefined" ? window.localStorage.getItem(LANGUAGE_STORAGE_KEY) : "";
            const explicit = typeof window !== "undefined" ? window.localStorage.getItem(LANGUAGE_EXPLICIT_STORAGE_KEY) === "1" : false;
            return explicit && (stored === LANGUAGE_EN || stored === LANGUAGE_IT) ? stored : remoteLanguage;
          });
        }
        if (!cancelled && data?.darkMode === true) {
          setDarkModeState((prev) => {
            const stored = typeof window !== "undefined" ? window.localStorage.getItem(DARK_MODE_STORAGE_KEY) : "";
            return stored === "1" || stored === "true" || stored === "0" || stored === "false" ? prev : data.darkMode;
          });
        }
      } catch (err) {
        console.warn("Failed to load user preferences:", err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [user?.uid]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
    }
    if (typeof document !== "undefined") {
      document.documentElement.lang = language;
    }
  }, [language]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.localStorage.setItem(DARK_MODE_STORAGE_KEY, darkMode ? "1" : "0");
    }
    if (typeof document !== "undefined") {
      document.documentElement.classList.toggle("dark", darkMode);
      document.documentElement.style.colorScheme = darkMode ? "dark" : "light";
    }
  }, [darkMode]);

  useEffect(() => applyTranslationsToDocument(language), [language]);

  const setLanguage = async (nextLanguage) => {
    if (nextLanguage !== LANGUAGE_EN && nextLanguage !== LANGUAGE_IT) return;
    setLanguageState(nextLanguage);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(LANGUAGE_EXPLICIT_STORAGE_KEY, "1");
    }
    if (!user?.uid) return;
    try {
      await setDoc(doc(db, "users", user.uid), { language: nextLanguage, languagePreferenceSet: true }, { merge: true });
    } catch (err) {
      console.warn("Failed to persist language preference:", err);
    }
  };

  const setDarkMode = async (nextDarkMode) => {
    const enabled = Boolean(nextDarkMode);
    setDarkModeState(enabled);
    if (!user?.uid) return;
    try {
      await setDoc(doc(db, "users", user.uid), { darkMode: enabled }, { merge: true });
    } catch (err) {
      console.warn("Failed to persist dark mode preference:", err);
    }
  };

  const value = useMemo(
    () => ({
      language,
      setLanguage,
      darkMode,
      setDarkMode,
      t: (input) => {
        return translateString(String(input ?? ""), language);
      },
    }),
    [darkMode, language]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}
