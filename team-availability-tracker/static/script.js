(() => {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

  // Application state synced strictly from the Flask + SQLite backend
  const state = {
    members: [],
    filter: "all",
    search: "",
    isLoading: false,
    inFlightIds: new Set(),
  };

  // DOM references
  const dom = {
    totalCount: document.getElementById("total-count"),
    availableCount: document.getElementById("available-count"),
    unavailableCount: document.getElementById("unavailable-count"),
    filterCountAll: document.getElementById("filter-count-all"),
    filterCountAvailable: document.getElementById("filter-count-available"),
    filterCountUnavailable: document.getElementById("filter-count-unavailable"),
    filterButtons: Array.from(document.querySelectorAll(".filter-btn")),
    searchInput: document.getElementById("search-input"),
    refreshButton: document.getElementById("refresh-button"),
    retryLoadButton: document.getElementById("retry-load-button"),
    resetFiltersButton: document.getElementById("reset-filters-button"),
    errorBanner: document.getElementById("error-banner"),
    errorMessage: document.getElementById("error-message"),
    errorDismiss: document.getElementById("error-dismiss"),
    membersGrid: document.getElementById("members-grid"),
    emptyState: document.getElementById("empty-state"),
    emptyTitle: document.getElementById("empty-title"),
    emptyDescription: document.getElementById("empty-description"),
    loadErrorState: document.getElementById("load-error-state"),
    loadErrorDescription: document.getElementById("load-error-description"),
    srStatus: document.getElementById("sr-status"),
  };

  function createSvgIcon(type) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.1");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    svg.classList.add("status-icon");

    if (type === "available") {
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("cx", "12");
      circle.setAttribute("cy", "12");
      circle.setAttribute("r", "9.5");
      const check = document.createElementNS(SVG_NS, "path");
      check.setAttribute("d", "m8.5 12.2 2.4 2.4 4.8-5");
      svg.append(circle, check);
    } else if (type === "saving") {
      svg.classList.add("is-spinning");
      const circle = document.createElementNS(SVG_NS, "path");
      circle.setAttribute("d", "M21 12a9 9 0 1 1-6.22-8.56");
      svg.append(circle);
    } else {
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("cx", "12");
      circle.setAttribute("cy", "12");
      circle.setAttribute("r", "9.5");
      const line = document.createElementNS(SVG_NS, "line");
      line.setAttribute("x1", "8.5");
      line.setAttribute("y1", "12");
      line.setAttribute("x2", "15.5");
      line.setAttribute("y2", "12");
      svg.append(circle, line);
    }

    return svg;
  }

  function getInitials(name) {
    const parts = String(name || "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    if (parts.length === 0) {
      return "?";
    }
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function showError(message) {
    dom.errorMessage.textContent = message;
    dom.errorBanner.hidden = false;
  }

  function hideError() {
    dom.errorBanner.hidden = true;
    dom.errorMessage.textContent = "";
  }

  function announce(message) {
    dom.srStatus.textContent = "";
    window.requestAnimationFrame(() => {
      dom.srStatus.textContent = message;
    });
  }

  function renderSkeletons(count = 8) {
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < count; i += 1) {
      const card = document.createElement("div");
      card.className = "skeleton-card";
      card.setAttribute("aria-hidden", "true");

      const topRow = document.createElement("div");
      topRow.className = "skeleton-row";

      const circle = document.createElement("div");
      circle.className = "skeleton-block skeleton-circle";

      const lines = document.createElement("div");
      lines.className = "skeleton-lines";

      const lineLg = document.createElement("div");
      lineLg.className = "skeleton-block skeleton-line-lg";

      const lineSm = document.createElement("div");
      lineSm.className = "skeleton-block skeleton-line-sm";

      lines.append(lineLg, lineSm);
      topRow.append(circle, lines);

      const footer = document.createElement("div");
      footer.className = "skeleton-footer";

      const label = document.createElement("div");
      label.className = "skeleton-block skeleton-label";

      const toggle = document.createElement("div");
      toggle.className = "skeleton-block skeleton-toggle";

      footer.append(label, toggle);
      card.append(topRow, footer);
      fragment.append(card);
    }

    dom.membersGrid.replaceChildren(fragment);
  }

  function updateSummaryCounts() {
    const total = state.members.length;
    const available = state.members.filter((m) => m.available === true).length;
    const unavailable = total - available;

    dom.totalCount.textContent = String(total);
    dom.availableCount.textContent = String(available);
    dom.unavailableCount.textContent = String(unavailable);

    dom.filterCountAll.textContent = String(total);
    dom.filterCountAvailable.textContent = String(available);
    dom.filterCountUnavailable.textContent = String(unavailable);
  }

  function getFilteredMembers() {
    const query = state.search.trim().toLowerCase();
    return state.members.filter((member) => {
      if (state.filter === "available" && !member.available) {
        return false;
      }
      if (state.filter === "unavailable" && member.available) {
        return false;
      }
      if (!query) {
        return true;
      }
      return (
        member.name.toLowerCase().includes(query) ||
        member.role.toLowerCase().includes(query)
      );
    });
  }

  function createMemberCard(member) {
    const isSaving = state.inFlightIds.has(member.id);
    const card = document.createElement("article");
    card.className = `member-card ${member.available ? "is-available" : "is-unavailable"}`;
    if (isSaving) {
      card.classList.add("is-saving");
    }
    card.dataset.memberId = String(member.id);

    // Identity section
    const identity = document.createElement("div");
    identity.className = "card-identity";

    const avatar = document.createElement("div");
    avatar.className = "member-avatar";
    avatar.textContent = getInitials(member.name);
    avatar.setAttribute("aria-hidden", "true");

    const info = document.createElement("div");
    info.className = "member-info";

    const nameEl = document.createElement("h2");
    nameEl.className = "member-name";
    nameEl.textContent = member.name;
    nameEl.title = member.name;

    const roleEl = document.createElement("p");
    roleEl.className = "member-role";
    roleEl.textContent = member.role;
    roleEl.title = member.role;

    info.append(nameEl, roleEl);
    identity.append(avatar, info);

    // Footer with status label & accessible toggle switch
    const footer = document.createElement("div");
    footer.className = "card-footer";

    const status = document.createElement("span");
    status.className = "status-label";

    const statusIcon = createSvgIcon(
      isSaving ? "saving" : member.available ? "available" : "unavailable"
    );
    const statusText = document.createElement("span");
    statusText.textContent = isSaving
      ? "Saving..."
      : member.available
        ? "Available"
        : "Unavailable";

    status.append(statusIcon, statusText);

    const toggleLabel = document.createElement("label");
    toggleLabel.className = isSaving ? "toggle-control is-disabled" : "toggle-control";
    toggleLabel.setAttribute(
      "title",
      `Toggle availability for ${member.name}`
    );

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.className = "toggle-input";
    checkbox.checked = member.available;
    checkbox.disabled = isSaving;
    checkbox.setAttribute("role", "switch");
    checkbox.setAttribute("aria-checked", String(member.available));
    checkbox.setAttribute(
      "aria-label",
      `Mark ${member.name} as ${member.available ? "unavailable" : "available"}`
    );

    const track = document.createElement("span");
    track.className = "toggle-track";
    track.setAttribute("aria-hidden", "true");

    const thumb = document.createElement("span");
    thumb.className = "toggle-thumb";
    track.append(thumb);

    checkbox.addEventListener("change", () => {
      handleToggleChange(member.id, checkbox.checked, checkbox, card, status);
    });

    toggleLabel.append(checkbox, track);
    footer.append(status, toggleLabel);
    card.append(identity, footer);

    return card;
  }

  function renderMembers() {
    updateSummaryCounts();
    dom.loadErrorState.hidden = true;

    const visibleMembers = getFilteredMembers();
    if (visibleMembers.length === 0) {
      dom.membersGrid.replaceChildren();
      dom.emptyState.hidden = false;

      if (state.members.length === 0) {
        dom.emptyTitle.textContent = "No team members found";
        dom.emptyDescription.textContent =
          "The database currently has no team member records.";
        dom.resetFiltersButton.hidden = true;
      } else {
        dom.emptyTitle.textContent = "No matching members";
        dom.emptyDescription.textContent =
          "Try clearing your search query or switching filters.";
        dom.resetFiltersButton.hidden = false;
      }
      return;
    }

    dom.emptyState.hidden = true;
    const fragment = document.createDocumentFragment();
    for (const member of visibleMembers) {
      fragment.append(createMemberCard(member));
    }
    dom.membersGrid.replaceChildren(fragment);
  }

  async function parseErrorMessage(response, fallback) {
    try {
      const data = await response.json();
      if (data && typeof data.error === "string" && data.error.trim()) {
        return data.error.trim();
      }
    } catch (_err) {
      // Ignore non-JSON error bodies and use friendly fallback
    }
    return fallback;
  }

  function isValidMember(record) {
    return (
      record !== null &&
      typeof record === "object" &&
      Number.isInteger(record.id) &&
      typeof record.name === "string" &&
      typeof record.role === "string" &&
      typeof record.available === "boolean"
    );
  }

  async function handleToggleChange(memberId, requestedAvailable, checkbox, card, statusEl) {
    const memberIndex = state.members.findIndex((m) => m.id === memberId);
    if (memberIndex === -1) {
      return;
    }

    const previousMember = state.members[memberIndex];
    const previousAvailable = previousMember.available;

    // Prevent conflicting repeated requests for the same member
    if (state.inFlightIds.has(memberId)) {
      checkbox.checked = previousAvailable;
      checkbox.setAttribute("aria-checked", String(previousAvailable));
      return;
    }

    state.inFlightIds.add(memberId);
    checkbox.disabled = true;
    const toggleControl = checkbox.closest(".toggle-control");
    if (toggleControl) {
      toggleControl.classList.add("is-disabled");
    }
    card.classList.add("is-saving");

    // Keep the card color and summary count tied to the last server-confirmed state
    checkbox.checked = previousAvailable;
    checkbox.setAttribute("aria-checked", String(previousAvailable));
    statusEl.replaceChildren(
      createSvgIcon("saving"),
      Object.assign(document.createElement("span"), { textContent: "Saving..." })
    );

    try {
      const response = await fetch(`/members/${encodeURIComponent(memberId)}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ available: requestedAvailable }),
      });

      if (!response.ok) {
        const serverMessage = await parseErrorMessage(
          response,
          `Could not update ${previousMember.name}'s availability.`
        );
        throw new Error(serverMessage);
      }

      const updatedMember = await response.json();
      if (!isValidMember(updatedMember) || updatedMember.id !== memberId) {
        throw new Error("Received an unexpected response from the server.");
      }

      // Only update confirmed state after server success
      const currentIndex = state.members.findIndex((m) => m.id === memberId);
      if (currentIndex !== -1) {
        state.members[currentIndex] = updatedMember;
      }

      hideError();
      announce(
        `${updatedMember.name} is now ${updatedMember.available ? "Available" : "Unavailable"}.`
      );
    } catch (error) {
      // Revert toggle to previous confirmed state and show a friendly error
      checkbox.checked = previousAvailable;
      checkbox.setAttribute("aria-checked", String(previousAvailable));
      const detail =
        error instanceof Error && error.message
          ? error.message
          : "Network request failed.";
      showError(
        `Could not update ${previousMember.name}'s availability (${detail}). Previous status has been kept.`
      );
      announce(`Update failed for ${previousMember.name}. Reverted to previous status.`);
    } finally {
      state.inFlightIds.delete(memberId);
      renderMembers();
    }
  }

  function setRefreshingUi(active) {
    dom.refreshButton.disabled = active;
    const icon = dom.refreshButton.querySelector(".btn-icon");
    if (icon) {
      icon.classList.toggle("is-spinning", active);
    }
  }

  async function loadMembers() {
    if (state.isLoading) {
      return;
    }

    state.isLoading = true;
    setRefreshingUi(true);
    dom.emptyState.hidden = true;
    dom.loadErrorState.hidden = true;

    if (state.members.length === 0) {
      renderSkeletons(8);
    }

    try {
      const response = await fetch("/members", {
        method: "GET",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });

      if (!response.ok) {
        const message = await parseErrorMessage(
          response,
          "Failed to load team availability from the server."
        );
        throw new Error(message);
      }

      const data = await response.json();
      if (!Array.isArray(data) || !data.every(isValidMember)) {
        throw new Error("Server returned invalid team member data.");
      }

      state.members = data;
      hideError();
      renderMembers();
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : "Unable to reach the server.";

      if (state.members.length === 0) {
        dom.membersGrid.replaceChildren();
        dom.totalCount.textContent = "–";
        dom.availableCount.textContent = "–";
        dom.unavailableCount.textContent = "–";
        dom.loadErrorDescription.textContent = message;
        dom.loadErrorState.hidden = false;
      } else {
        showError(`Could not refresh team data: ${message}`);
      }
    } finally {
      state.isLoading = false;
      setRefreshingUi(false);
    }
  }

  function setActiveFilter(nextFilter) {
    state.filter = nextFilter;
    for (const button of dom.filterButtons) {
      const isActive = button.dataset.filter === nextFilter;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-selected", String(isActive));
    }
    renderMembers();
  }

  function resetFilters() {
    state.search = "";
    dom.searchInput.value = "";
    setActiveFilter("all");
  }

  // Wire event handlers
  for (const button of dom.filterButtons) {
    button.addEventListener("click", () => {
      setActiveFilter(button.dataset.filter || "all");
    });
  }

  dom.searchInput.addEventListener("input", (event) => {
    state.search = event.target.value;
    renderMembers();
  });

  dom.refreshButton.addEventListener("click", () => {
    loadMembers();
  });

  dom.retryLoadButton.addEventListener("click", () => {
    loadMembers();
  });

  dom.resetFiltersButton.addEventListener("click", () => {
    resetFilters();
  });

  dom.errorDismiss.addEventListener("click", () => {
    hideError();
  });

  // Initial database load
  loadMembers();
})();
