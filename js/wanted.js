// Load, save, and clear the user's wanted-card list with unsaved-change protection.
function initWantedPage() {
  const cardsBox = document.querySelector("#wantedCards");
  const status = document.querySelector("#wantedStatus");
  let savedValue = "";

  try {
    cardsBox.value = localStorage.getItem(WANTED_CARDS_KEY) || "";
    savedValue = cardsBox.value;
  } catch {
    status.textContent = "Could not load wanted cards from browser storage.";
  }

  document.querySelector("#saveWanted").addEventListener("click", () => {
    try {
      cardsBox.value = formatOwnedList(cardsBox.value);
      localStorage.setItem(WANTED_CARDS_KEY, cardsBox.value);
      savedValue = cardsBox.value;
      status.textContent = "Saved your wanted cards.";
    } catch {
      status.textContent = "Could not save wanted cards in browser storage.";
    }
  });

  guardUnsavedChanges(() => cardsBox.value !== savedValue);

  document.querySelector("#clearWanted").addEventListener("click", () => {
    cardsBox.value = "";
    try {
      localStorage.setItem(WANTED_CARDS_KEY, "");
      savedValue = "";
      status.textContent = "Cleared your wanted-card list.";
    } catch {
      status.textContent = "Could not clear wanted cards in browser storage.";
    }
  });
}
