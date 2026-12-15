// venue-service.js
(() => {
  "use strict";

  const App = (window.App = window.App || {});
  const { state } = App;
  
  /* =========================
     HELPERS
  ========================= */

  function ensureVenueState() {
    if (!state.logic) state.logic = {};
    if (!Array.isArray(state.logic.venues)) state.logic.venues = [];
  }

  function ensureVenueUIState() {
    if (!state.logic) state.logic = {};
    if (typeof state.logic.adminVenueQuery !== "string") state.logic.adminVenueQuery = "";
    if (!Array.isArray(state.logic.adminVenueSuggestions)) state.logic.adminVenueSuggestions = [];
    if (!("selectedVenueId" in state.logic)) state.logic.selectedVenueId = null;
  }

  function safeString(value) {
    return String(value ?? "").trim();
  }

  function safeLower(value) {
    return safeString(value).toLowerCase();
  }

  function toNumberOrNull(value) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function makeVenueId() {
    if (App.util?.makeId) return App.util.makeId("venue");
    return `venue_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  }

  function cloneVenue(venue) {
    return venue
      ? {
          ...venue,
          genres: Array.isArray(venue.genres)
            ? [...venue.genres]
            : []
        }
      : null;
  }

  function normalizeVenue(raw = {}) {
  const name = safeString(raw.name);
  const address = safeString(raw.address);
  const neighborhood = safeString(raw.neighborhood);
  const instagramUrl = safeString(raw.instagramUrl);
  const websiteUrl = safeString(raw.websiteUrl);
  const mapsUrl = safeString(raw.mapsUrl);
  const menuUrl = safeString(raw.menuUrl ?? raw.menu_url);
  const menuType = safeString(raw.menuType ?? raw.menu_type);
  const guideGroup = safeString(raw.guideGroup ?? raw.guide_group);
  const genres = Array.isArray(raw.genres)
  ? [...new Set(
      raw.genres
        .map((genre) => safeString(genre).toLowerCase())
        .filter(Boolean)
    )]
  : [];
  const notes = safeString(raw.notes);

  const lat = toNumberOrNull(raw.lat);
  const lng = toNumberOrNull(raw.lng);

  return {
    id: safeString(raw.id) || makeVenueId(),
    name,
    address,
    neighborhood,
    lat,
    lng,
    instagramUrl,
    websiteUrl,
    mapsUrl,
    menuUrl,
    menuType,
    guideGroup,
    genres,
    notes,
    createdAt: safeString(raw.createdAt) || new Date().toISOString(),
    updatedAt: safeString(raw.updatedAt) || new Date().toISOString()
  };
}

  function validateVenue(raw = {}) {
    const name = safeString(raw.name);
    const lat = toNumberOrNull(raw.lat);
    const lng = toNumberOrNull(raw.lng);

    if (!name) {
      return { ok: false, error: "VENUE_NAME_REQUIRED" };
    }

    if (lat === null || lng === null) {
      return { ok: false, error: "VENUE_COORDS_REQUIRED" };
    }

    return { ok: true };
  }

  function findVenueIndexById(venueId) {
    ensureVenueState();
    return state.logic.venues.findIndex((v) => v.id === venueId);
  }

  function getAllVenuesInternal() {
    ensureVenueState();
    return state.logic.venues;
  }

  /* =========================
     READ
  ========================= */

  function listVenues() {
    return getAllVenuesInternal().map(cloneVenue);
  }

  function getVenueById(venueId) {
    if (!venueId) return null;
    const venue = getAllVenuesInternal().find((v) => v.id === venueId);
    return cloneVenue(venue);
  }

  function searchVenuesByName(query, limit = 8) {
    const q = safeLower(query);
    if (!q) return [];

    const venues = getAllVenuesInternal();

    return venues
      .map((venue) => {
        const name = safeLower(venue.name);
        const address = safeLower(venue.address);
        const neighborhood = safeLower(venue.neighborhood);

        let score = 0;

        if (name === q) score += 100;
        else if (name.startsWith(q)) score += 60;
        else if (name.includes(q)) score += 40;

        if (address.includes(q)) score += 20;
        if (neighborhood.includes(q)) score += 10;

        return { venue, score };
      })
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.venue.name.localeCompare(b.venue.name))
      .slice(0, limit)
      .map((x) => cloneVenue(x.venue));
  }

  /* =========================
     WRITE
  ========================= */

  function addVenue(rawVenue = {}, options = {}) {
    ensureVenueState();

    const validation = validateVenue(rawVenue);
    if (!validation.ok) {
      return {
        ok: false,
        error: validation.error
      };
    }

    const venue = normalizeVenue(rawVenue);

    const duplicate = state.logic.venues.find((v) => {
      const sameName = safeLower(v.name) === safeLower(venue.name);
      const sameLat = v.lat === venue.lat;
      const sameLng = v.lng === venue.lng;
      return sameName && sameLat && sameLng;
    });

    if (duplicate) {
      return {
        ok: false,
        error: "VENUE_DUPLICATE",
        venue: cloneVenue(duplicate)
      };
    }

        App.store?.dispatch?.({
        type: "ADD_VENUE",
        venue
  });
    if (options.persist) {
      App.storage?.saveVenues?.();
    }

    return {
      ok: true,
      venue: cloneVenue(venue)
    };
  }

function findExistingVenueFromEventData({ name, lat, lng }) {
  ensureVenueState();

  const targetName = safeLower(name);
  if (!targetName || lat === null || lng === null) return null;

  return state.logic.venues.find((v) => {
    const venueName = safeLower(v?.name);
    const sameName = venueName === targetName;

    const vLat = toNumberOrNull(v?.lat);
    const vLng = toNumberOrNull(v?.lng);

    if (!sameName || vLat === null || vLng === null) return false;

    if (typeof App.util?.distanceKm === "function") {
      return App.util.distanceKm(lat, lng, vLat, vLng) <= 0.12;
    }

    return vLat === lat && vLng === lng;
  }) || null;
}

    async function ensureVenueExistsFromEventData(eventLike = {}) {
      ensureVenueState();

      const name = safeString(eventLike.placeName || eventLike.name);
      const address = safeString(
        eventLike.address ||
        eventLike.venueAddress ||
        eventLike.displayName ||
        eventLike.display_name
      );
      const neighborhood = safeString(eventLike.neighborhood);
      const lat = toNumberOrNull(eventLike.lat);
      const lng = toNumberOrNull(eventLike.lng);
      const guideGroup = safeString(eventLike.guideGroup ?? eventLike.guide_group);

      if (!name || lat === null || lng === null) {
        return { ok: false, error: "INVALID_EVENT_VENUE_DATA" };
      }

      const existingVenue = state.logic.venues.find((v) => {
        const sameName = safeLower(v?.name) === safeLower(name);

        const vLat = toNumberOrNull(v?.lat);
        const vLng = toNumberOrNull(v?.lng);

        if (!sameName || vLat === null || vLng === null) return false;

        if (typeof App.util?.distanceKm === "function") {
          return App.util.distanceKm(lat, lng, vLat, vLng) <= 0.12;
        }

        return vLat === lat && vLng === lng;
      });

      if (existingVenue) {
        const patch = {};

        const currentGuideGroup = safeString(existingVenue.guideGroup);
        const currentAddress = safeString(existingVenue.address);
        const currentNeighborhood = safeString(existingVenue.neighborhood);

        const addressLooksLikeName =
          currentAddress && safeLower(currentAddress) === safeLower(existingVenue.name);

        if (guideGroup && !currentGuideGroup) {
          patch.guideGroup = guideGroup;
        }

        if (address && (!currentAddress || addressLooksLikeName)) {
          patch.address = address;
        }

        if (neighborhood && !currentNeighborhood) {
          patch.neighborhood = neighborhood;
        }

        if (Object.keys(patch).length && App.venues?.updateVenueRemote) {
          const updated = await App.venues.updateVenueRemote(existingVenue.id, patch);

          if (updated?.ok) {
            return {
              ok: true,
              venue: cloneVenue(updated.venue),
              duplicate: true,
              updated: true
            };
          }
        }

        return {
          ok: true,
          venue: cloneVenue(existingVenue),
          duplicate: true
        };
      }

      return await addVenueRemote({
        name,
        address,
        neighborhood,
        lat,
        lng,
        guideGroup: guideGroup || "otros"
      });
    }

  function updateVenue(venueId, patch = {}, options = {}) {
    ensureVenueState();

    const idx = findVenueIndexById(venueId);
    if (idx < 0) {
      return { ok: false, error: "VENUE_NOT_FOUND" };
    }

    const current = state.logic.venues[idx];
    const merged = {
      ...current,
      ...patch,
      id: current.id,
      createdAt: current.createdAt
    };

    const validation = validateVenue(merged);
    if (!validation.ok) {
      return {
        ok: false,
        error: validation.error
      };
    }

    const normalized = normalizeVenue(merged);
    normalized.id = current.id;
    normalized.createdAt = current.createdAt;
    normalized.updatedAt = new Date().toISOString();

App.store?.dispatch?.({
  type: "REPLACE_VENUE",
  venueId,
  venue: normalized
});

    if (options.persist) {
      App.storage?.saveVenues?.();
    }

    return {
      ok: true,
      venue: cloneVenue(normalized)
    };
  }

  async function updateVenueRemote(venueId, patch = {}) {
  ensureVenueState();

  const idx = findVenueIndexById(venueId);
  if (idx < 0) {
    return { ok: false, error: "VENUE_NOT_FOUND" };
  }

  const current = state.logic.venues[idx];

  const merged = {
    ...current,
    ...patch,
    id: current.id,
    createdAt: current.createdAt
  };

  const validation = validateVenue(merged);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const normalized = normalizeVenue(merged);
  normalized.id = current.id;
  normalized.createdAt = current.createdAt;
  normalized.updatedAt = new Date().toISOString();

  const remote = await App.storage?.updateVenueRemote?.(normalized);
  if (!remote?.ok) return remote;

  App.store?.dispatch?.({
    type: "REPLACE_VENUE",
    venueId,
    venue: remote.venue
  });

  if (App.storage?.saveVenues) {
    App.storage.saveVenues();
  }

  return {
    ok: true,
    venue: cloneVenue(remote.venue)
  };
}

  function removeVenue(venueId, options = {}) {
  ensureVenueState();

  const idx = findVenueIndexById(venueId);
  if (idx < 0) {
    return { ok: false, error: "VENUE_NOT_FOUND" };
  }

  const removed = state.logic.venues[idx];

  const out = App.store?.dispatch?.({
    type: "REMOVE_VENUE",
    venueId
  });

  if (!out?.ok) {
    return { ok: false, error: out?.error || "REMOVE_VENUE_FAILED" };
  }

  if (options.persist) {
    App.storage?.saveVenues?.();
  }

  return {
    ok: true,
    venue: cloneVenue(removed)
  };
}

async function removeVenueRemote(venueId) {
  ensureVenueState();

  const id = safeString(venueId);

  if (!id) {
    return { ok: false, error: "INVALID_VENUE_ID" };
  }

  const venue = getVenueById(id);

  if (!venue) {
    return { ok: false, error: "VENUE_NOT_FOUND" };
  }

  const remote = await App.storage?.deleteVenueRemote?.(id);

  if (!remote?.ok) {
    return {
      ok: false,
      error: remote?.error || "DELETE_VENUE_REMOTE_FAILED"
    };
  }

  const local = removeVenue(id, { persist: true });

  if (!local?.ok) {
    // Si por alguna razón no pudo limpiar el estado local,
    // recargamos desde Supabase para que la app quede sincronizada.
    await loadVenuesRemote();

    return {
      ok: true,
      venue,
      reloaded: true
    };
  }

  return {
    ok: true,
    venue
  };
}

  function replaceAllVenues(rawVenues = []) {
    ensureVenueState();

    const next = Array.isArray(rawVenues)
      ? rawVenues
          .map((raw) => normalizeVenue(raw))
          .filter((venue) => validateVenue(venue).ok)
      : [];

App.store?.dispatch?.({
  type: "SET_ALL_VENUES",
  venues: next
});

    return {
      ok: true,
      count: next.length
    };
  }

  async function addVenueRemote(rawVenue = {}) {
  ensureVenueState();

  const validation = validateVenue(rawVenue);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  const venue = normalizeVenue(rawVenue);

  const duplicate = state.logic.venues.find((v) => {
    const sameName = safeLower(v.name) === safeLower(venue.name);
    const sameLat = v.lat === venue.lat;
    const sameLng = v.lng === venue.lng;
    return sameName && sameLat && sameLng;
  });

  if (duplicate) {
    return { ok: true, venue: cloneVenue(duplicate), duplicate: true };
  }

  const remote = await App.storage?.insertVenue?.(venue);
  if (!remote?.ok) return remote;

App.store?.dispatch?.({
  type: "ADD_VENUE",
  venue: remote.venue
});

  if (App.storage?.saveVenues) {
    App.storage.saveVenues();
  }

  return { ok: true, venue: cloneVenue(remote.venue) };
}

async function loadVenuesRemote() {
  const result = await App.storage?.loadVenuesRemote?.();
  if (!result?.ok) return result;

  if (App.storage?.saveVenues) {
    App.storage.saveVenues();
  }

  return result;
}

  /* =========================
     ADMIN UI SUPPORT
  ========================= */

  function selectVenueForAdmin(venueId) {
    ensureVenueUIState();

    const venue = getVenueById(venueId);
    if (!venue) {
      return { ok: false, error: "VENUE_NOT_FOUND" };
    }

App.store?.dispatch?.({
  type: "SET_SELECTED_VENUE_ID",
  value: venue.id
});
    state.logic.adminVenueQuery = venue.name;
    state.logic.adminVenueSuggestions = [];

    return {
      ok: true,
      venue
    };
  }

  function clearSelectedVenueForAdmin() {
    ensureVenueUIState();

App.store?.dispatch?.({
  type: "SET_SELECTED_VENUE_ID",
  value: null
});
    state.logic.adminVenueQuery = "";
    state.logic.adminVenueSuggestions = [];

    return { ok: true };
  }

  /* =========================
     PUBLIC API
  ========================= */

  App.venues = {
  listVenues,
  getVenueById,
  searchVenuesByName,
  addVenue,
  addVenueRemote,
  ensureVenueExistsFromEventData,
  updateVenue,
  updateVenueRemote,
  removeVenue,
  removeVenueRemote,
  replaceAllVenues,
  loadVenuesRemote,
  selectVenueForAdmin,
  clearSelectedVenueForAdmin
};
})();