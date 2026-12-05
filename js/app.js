const pages = {
  deck: { element: "#deckPage", initialize: initDeckPage },
  owned: { element: "#ownedPage", initialize: initOwnedPage },
  wanted: { element: "#wantedPage", initialize: initWantedPage },
  data: { element: "#dataPage", initialize: initDataPage },
  about: { element: "#aboutPage" }
};

const requestedPage = new URLSearchParams(location.search).get("page");
const page = Object.hasOwn(pages, requestedPage) ? requestedPage : "deck";

for (const [name, { element }] of Object.entries(pages)) {
  document.querySelector(element).hidden = name !== page;
  const link = document.querySelector(`#${name}Nav`);
  if (name === page) link.setAttribute("aria-current", "page");
}

pages[page].initialize?.();
