
const $ = selector => document.querySelector(selector);

const API = "/api";

const escapeHTML = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
}[char]));

const STATUS_CLASS = {
    "Pending": "status-pending",
    "In Progress": "status-progress",
    "Cleaned": "status-cleaned"
};

const MARKER_CLASS = {
    "Pending": "marker-pending",
    "In Progress": "marker-progress",
    "Cleaned": "marker-cleaned"
};

const categoryEmoji = {
    Roadside: "🛣️",
    Lake: "🌊",
    Park: "🌳",
    Beach: "🏖️",
    Residential: "🏠",
    Other: "📍"
};

let reports = [];
let pickups = [];

let currentRole = "Resident";
let currentUser = null;
let selectedPhoto = null;
let selectedAfterPhoto = null;
let selectedReportId = null;
let selectingLocation = false;
let toastTimer;

const markerLayers = new Map();

function localDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

function nextDate(offset) {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return localDate(date);
}

function toast(message) {
    const el = $("#toast");
    el.textContent = message;
    el.classList.add("show");

    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("show"), 3000);
}

function openModal(id) {
    $("#" + id).classList.add("open");
    document.body.style.overflow = "hidden";
}

function closeModal(modal) {
    if (!modal) return;

    modal.classList.remove("open");

    if (!document.querySelector(".modal-backdrop.open")) {
        document.body.style.overflow = "";
    }
}

// BACKEND CONNECTION

async function apiRequest(url, options = {}) {
    const response = await fetch(API + url, options);

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.error || "Request failed");
    }

    return data;
}

async function loadData() {
    try {
        reports = await apiRequest("/reports");
        pickups = currentRole === "Collector" ? await apiRequest("/pickups") : [];

        renderStats();
        renderRecentReports();
        renderMarkers();

    } catch (error) {
        console.error(error);
        if (error.message.includes("log in")) {
            window.location.href = "/login";
            return;
        }
        toast(error.message || "Backend connection failed. Check Flask.");
    }
}

// MODAL CONTROLS

document.querySelectorAll("[data-close]").forEach(button => {
    button.addEventListener("click", () => {
        closeModal(button.closest(".modal-backdrop"));
    });
});

document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
    backdrop.addEventListener("click", event => {
        if (event.target === backdrop) closeModal(backdrop);
    });
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        const modal = document.querySelector(".modal-backdrop.open");
        if (modal) closeModal(modal);
    }
});

// USER ROLES

function updateRoleUI() {
    $("#currentRole").textContent = currentRole;
    $("#reportButton").hidden = currentRole !== "Resident";
    $("#pickupButton").hidden = currentRole === "Authority";
    $("#pickupButton").textContent = currentRole === "Collector"
        ? "Open collector dashboard →"
        : "Schedule a pickup →";
    if (currentUser) {
        $("#roleButton").title = `${currentUser.name} · ${currentUser.email}`;
    }
    renderRecentReports();
    renderStats();
    renderMarkers();
}

$("#logoutButton").addEventListener("click", async () => {
    try {
        await apiRequest("/auth/logout", { method: "POST" });
        window.location.href = "/login";
    } catch (error) {
        toast(error.message);
    }
});

// REPORT FORM

$("#reportButton").addEventListener("click", () => {
    $("#reportForm").reset();
    $("#photoPreview").hidden = true;

    selectedPhoto = null;
    selectedReportId = null;
    selectingLocation = false;

    window.reportMapSelection = null;

    $("#locationHelp").textContent =
        "You can select a point on the map or enter a location name.";

    openModal("reportModal");
});

// PHOTO PREVIEW

$("#reportPhoto").addEventListener("change", event => {
    const file = event.target.files[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
        toast("Please select an image.");
        event.target.value = "";
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        toast("Image must be under 5 MB.");
        event.target.value = "";
        return;
    }

    selectedPhoto = file;

    const reader = new FileReader();

    reader.onload = () => {
        $("#photoPreview").src = reader.result;
        $("#photoPreview").hidden = false;
    };

    reader.readAsDataURL(file);
});

// SUBMIT GARBAGE REPORT

$("#reportForm").addEventListener("submit", async event => {
    event.preventDefault();

    const location = $("#reportLocation").value.trim();

    if (!location) {
        toast("Please enter a location.");
        return;
    }

    const chosen = window.reportMapSelection;

    let lat = chosen?.lat ?? 12.9716;
    let lng = chosen?.lng ?? 77.5946;

    if (!chosen && location.toLowerCase().includes("chennai")) {
        lat = 13.0827;
        lng = 80.2707;
    }

    const formData = new FormData();

    formData.append("title", $("#reportTitle").value.trim());
    formData.append("category", $("#reportCategory").value);
    formData.append("location", location);
    formData.append("lat", lat);
    formData.append("lng", lng);

    if (selectedPhoto) {
        formData.append("photo", selectedPhoto);
    }

    try {
        const report = await apiRequest("/reports", {
            method: "POST",
            body: formData
        });

        window.reportMapSelection = null;
        selectedPhoto = null;

        closeModal($("#reportModal"));

        await loadData();

        toast("Report saved successfully!");

        map.setView([report.lat, report.lng], 14);

        showReportDetails(report.id);

    } catch (error) {
        console.error(error);
        toast(error.message);
    }
});

// SELECT LOCATION ON MAP

$("#pickLocationButton").addEventListener("click", () => {
    selectingLocation = true;

    closeModal($("#reportModal"));

    map.invalidateSize();

    toast("Click the desired location on the map.");
});

// GPS LOCATION

$("#gpsButton").addEventListener("click", () => {
    if (!navigator.geolocation) {
        toast("GPS is not supported by this browser.");
        return;
    }

    toast("Requesting your location...");

    navigator.geolocation.getCurrentPosition(position => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;

        window.reportMapSelection = {
            lat: latitude,
            lng: longitude
        };

        $("#locationHelp").textContent =
            `GPS: ${latitude.toFixed(5)}, ${longitude.toFixed(5)}`;

        map.setView([latitude, longitude], 16);

        toast("GPS location selected.");

    }, () => {
        toast("Location unavailable. Check browser permission.");
    }, {
        enableHighAccuracy: true,
        timeout: 10000
    });
});

// HOUSEHOLD PICKUP FORM

$("#pickupButton").addEventListener("click", () => {
    if (currentRole === "Collector") {
        renderCollectorDashboard();
        openModal("collectorModal");
    } else {
        $("#pickupForm").reset();
        $("#pickupDate").min = localDate(new Date());
        $("#pickupDate").value = nextDate(1);

        openModal("pickupModal");
    }
});

$("#pickupForm").addEventListener("submit", async event => {
    event.preventDefault();

    const date = $("#pickupDate").value;

    if (date < localDate(new Date())) {
        toast("Choose today or a future date.");
        return;
    }

    const pickupData = {
        name: $("#residentName").value.trim(),
        address: $("#pickupAddress").value.trim(),
        date: date,
        time: $("#pickupTime").value,
        waste: $("#wasteType").value
    };

    try {
        await apiRequest("/pickups", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(pickupData)
        });

        closeModal($("#pickupModal"));

        await loadData();

        toast("Pickup request saved successfully!");

    } catch (error) {
        console.error(error);
        toast(error.message);
    }
});

// DASHBOARD STATISTICS

function renderStats() {
    $("#pendingCount").textContent =
        reports.filter(r => r.status === "Pending").length;

    $("#progressCount").textContent =
        reports.filter(r => r.status === "In Progress").length;

    $("#cleanedCount").textContent =
        reports.filter(r => r.status === "Cleaned").length;

    $("#totalCount").textContent = reports.length;
}

// FILTER REPORTS

function filteredReports() {
    const query = $("#searchInput").value.trim().toLowerCase();
    const category = $("#categoryFilter").value;
    const status = $("#statusFilter").value;

    return reports.filter(report => {
        const text =
            `${report.title} ${report.location} ${report.category}`.toLowerCase();

        return (!query || text.includes(query)) &&
            (category === "All" || report.category === category) &&
            (status === "All" || report.status === status);
    });
}

// RECENT REPORTS

function renderRecentReports() {
    const recent = $("#recentReports");
    const list = filteredReports().slice(0, 5);

    if (!list.length) {
        recent.innerHTML =
            '<div class="empty-state">No reports match your filters.</div>';
        return;
    }

    recent.innerHTML = list.map(report => `
        <div class="recent-item"
             data-report-id="${report.id}"
             role="button"
             tabindex="0">

            <div class="report-avatar">
                ${categoryEmoji[report.category] || "📍"}
            </div>

            <div class="recent-info">
                <b>${escapeHTML(report.title)}</b>
                <small>
                    ${escapeHTML(report.location)} · ${escapeHTML(report.date)}
                </small>
            </div>

            <span class="status-pill ${STATUS_CLASS[report.status]}">
                ${escapeHTML(report.status)}
            </span>
        </div>
    `).join("");

    recent.querySelectorAll("[data-report-id]").forEach(item => {
        const open = () => showReportDetails(Number(item.dataset.reportId));

        item.addEventListener("click", open);

        item.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                open();
            }
        });
    });
}

// LEAFLET MAP

const map = L.map("map", {
    zoomControl: true
}).setView([12.9716, 77.5946], 12);

L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
}).addTo(map);

function markerIcon(status) {
    return L.divIcon({
        className: "",
        html: `<div class="map-marker ${MARKER_CLASS[status]}"></div>`,
        iconSize: [27, 27],
        iconAnchor: [13, 13]
    });
}

function renderMarkers() {
    markerLayers.forEach(marker => map.removeLayer(marker));
    markerLayers.clear();

    filteredReports().forEach(report => {
        const marker = L.marker([report.lat, report.lng], {
            icon: markerIcon(report.status),
            title: report.title
        }).addTo(map);

        marker.bindTooltip(escapeHTML(report.title), {
            direction: "top",
            offset: [0, -9]
        });

        marker.on("click", () => {
            if (selectingLocation) {
                window.reportMapSelection = {
                    lat: report.lat,
                    lng: report.lng
                };

                $("#reportLocation").value = report.location;

                $("#locationHelp").textContent =
                    `Selected: ${report.lat.toFixed(5)}, ${report.lng.toFixed(5)}`;

                selectingLocation = false;

                openModal("reportModal");
                return;
            }

            showReportDetails(report.id);
        });

        markerLayers.set(report.id, marker);
    });

    $("#visibleReports").textContent =
        `Showing ${filteredReports().length} of ${reports.length} reports`;
}

map.on("click", event => {
    if (!selectingLocation) return;

    window.reportMapSelection = {
        lat: event.latlng.lat,
        lng: event.latlng.lng
    };

    $("#reportLocation").value =
        `Map location (${event.latlng.lat.toFixed(5)}, ${event.latlng.lng.toFixed(5)})`;

    $("#locationHelp").textContent =
        "Map location selected. Submit the report when ready.";

    selectingLocation = false;

    openModal("reportModal");
});

// AUTHORITY CLEANUP ACTIONS

function renderDetailActions(report) {
    if (currentRole !== "Authority") {
        return '<p class="field-help">Only an Authority account can update cleanup status.</p>';
    }

    if (report.status === "Pending") {
        return `
            <div class="action-row">
                <button class="primary-button"
                        data-action="start"
                        data-id="${report.id}">
                    Start cleanup →
                </button>
            </div>
        `;
    }

    if (report.status === "In Progress") {
        return `
            <div class="action-row">
                <label class="secondary-button" for="afterPhotoInput">
                    📷 Choose after-photo
                </label>

                <input id="afterPhotoInput"
                       type="file"
                       accept="image/*"
                       hidden>

                <button class="primary-button"
                        data-action="complete"
                        data-id="${report.id}">
                    Mark cleaned ✓
                </button>
            </div>

            <p class="field-help">
                Choose an after-cleaning photo before marking this location cleaned.
            </p>
        `;
    }

    return '<p class="field-help">This location is marked cleaned.</p>';
}

// SHOW REPORT DETAILS

function showReportDetails(id) {
    const report = reports.find(item => item.id === id);

    if (!report) return;

    selectedReportId = id;
    selectedAfterPhoto = null;

    $("#detailTitle").textContent = report.title;

    $("#detailSubtitle").textContent =
        `${report.location} · Report #${report.id}`;

    const photo = report.photo
        ? `<img class="detail-image"
                src="${report.photo}"
                alt="Reported garbage location">`
        : '<div class="empty-state">📷 No report photo uploaded.</div>';

    let beforeAfter = "";

    if (report.status === "Cleaned") {
        const before = report.beforePhoto || report.photo;
        const after = report.afterPhoto;

        if (before || after) {
            beforeAfter = `
                <div class="before-after">

                    <figure>
                        ${before
                            ? `<img src="${before}" alt="Before cleaning">`
                            : '<div class="empty-state">No before-photo</div>'}
                        <figcaption>Before cleaning</figcaption>
                    </figure>

                    <figure>
                        ${after
                            ? `<img src="${after}" alt="After cleaning">`
                            : '<div class="empty-state">No after-photo</div>'}
                        <figcaption>After cleaning</figcaption>
                    </figure>

                </div>
            `;
        }
    }

    $("#detailContent").innerHTML = `
        ${photo}

        <div class="detail-meta">

            <div class="meta-card">
                <small>Category</small>
                <b>${escapeHTML(report.category)}</b>
            </div>

            <div class="meta-card">
                <small>Cleanup status</small>
                <span class="status-pill ${STATUS_CLASS[report.status]}">
                    ${escapeHTML(report.status)}
                </span>
            </div>

            <div class="meta-card">
                <small>Location</small>
                <b>${escapeHTML(report.location)}</b>
            </div>

            <div class="meta-card">
                <small>Reported</small>
                <b>${escapeHTML(report.date)}</b>
            </div>

        </div>

        <p style="font-size:12px;line-height:1.7;color:#65736a">
            ${escapeHTML(report.description || "")}
        </p>

        ${beforeAfter}

        ${renderDetailActions(report)}
    `;

    // AFTER PHOTO PREVIEW AND SELECTION

    const afterInput = $("#afterPhotoInput");

    if (afterInput) {
        afterInput.addEventListener("change", event => {
            const file = event.target.files[0];

            if (!file) return;

            if (!file.type.startsWith("image/") ||
                file.size > 5 * 1024 * 1024) {

                toast("Choose an image under 5 MB.");
                event.target.value = "";
                return;
            }

            selectedAfterPhoto = file;

            toast("After-photo selected. Click Mark cleaned.");
        });
    }

    // STATUS BUTTONS

    $("#detailContent").querySelectorAll("[data-action]").forEach(button => {
        button.addEventListener("click", async () => {
            if (currentRole !== "Authority") {
                toast("Switch to Authority mode first.");
                return;
            }

            const reportId = Number(button.dataset.id);
            const action = button.dataset.action;

            try {
                if (action === "start") {
                    await apiRequest(`/reports/${reportId}/status`, {
                        method: "PATCH",
                        headers: {
                            "Content-Type": "application/json"
                        },
                        body: JSON.stringify({
                            status: "In Progress"
                        })
                    });

                    toast("Cleanup started!");

                } else if (action === "complete") {
                    if (!selectedAfterPhoto) {
                        toast("Please select an after-cleanup photo first.");
                        return;
                    }

                    const formData = new FormData();
                    formData.append("photo", selectedAfterPhoto);

                    await apiRequest(
                        `/reports/${reportId}/after-photo`,
                        {
                            method: "PATCH",
                            body: formData
                        }
                    );

                    selectedAfterPhoto = null;

                    toast("Cleanup completed successfully!");
                }

                await loadData();
                showReportDetails(reportId);

            } catch (error) {
                console.error(error);
                toast(error.message);
            }
        });
    });

    openModal("detailModal");
}

// SEARCH AND FILTERS

$("#searchInput").addEventListener("input", () => {
    renderMarkers();
    renderRecentReports();
});

$("#categoryFilter").addEventListener("change", () => {
    renderMarkers();
    renderRecentReports();
});

$("#statusFilter").addEventListener("change", () => {
    renderMarkers();
    renderRecentReports();
});

// RESET MAP

$("#resetMapButton").addEventListener("click", () => {
    map.setView([12.9716, 77.5946], 12);

    $("#searchInput").value = "";
    $("#categoryFilter").value = "All";
    $("#statusFilter").value = "All";

    renderMarkers();
    renderRecentReports();
});

// SHOW CURRENT GPS LOCATION

$("#locateButton").addEventListener("click", () => {
    if (!navigator.geolocation) {
        toast("GPS is not supported.");
        return;
    }

    toast("Requesting your location...");

    navigator.geolocation.getCurrentPosition(position => {
        const latitude = position.coords.latitude;
        const longitude = position.coords.longitude;

        map.setView([latitude, longitude], 15);

        L.circleMarker([latitude, longitude], {
            radius: 8,
            color: "#fff",
            weight: 3,
            fillColor: "#2477f3",
            fillOpacity: 1
        }).addTo(map)
          .bindPopup("Your current location")
          .openPopup();

        toast("Showing your current location.");

    }, () => {
        toast("Could not get location. Check browser permissions.");
    }, {
        enableHighAccuracy: true,
        timeout: 10000
    });
});

// COLLECTOR DASHBOARD

function renderCollectorDashboard() {
    const content = $("#collectorContent");

    if (!pickups.length) {
        content.innerHTML =
            '<div class="empty-state">No pickup requests yet.</div>';
        return;
    }

    const counts = {
        requested: pickups.filter(p => p.status === "Requested").length,
        accepted: pickups.filter(p => p.status === "Accepted").length,
        completed: pickups.filter(p => p.status === "Completed").length
    };

    content.innerHTML = `
        <div class="stats-grid"
             style="grid-template-columns:repeat(3,minmax(0,1fr));margin-bottom:18px">

            <div class="stat-card">
                <div class="stat-top">New requests</div>
                <div class="stat-number">${counts.requested}</div>
            </div>

            <div class="stat-card">
                <div class="stat-top">Accepted</div>
                <div class="stat-number">${counts.accepted}</div>
            </div>

            <div class="stat-card">
                <div class="stat-top">Completed</div>
                <div class="stat-number">${counts.completed}</div>
            </div>

        </div>

        ${pickups.map(pickup => `
            <article class="request-card">

                <h4>
                    Pickup #${pickup.id} · ${escapeHTML(pickup.name)}
                </h4>

                <p>
                    <b>Address:</b> ${escapeHTML(pickup.address)}
                </p>

                <p>
                    <b>Schedule:</b>
                    ${escapeHTML(pickup.date)} · ${escapeHTML(pickup.time)}
                </p>

                <p>
                    <b>Waste:</b> ${escapeHTML(pickup.waste)}
                </p>

                <p>
                    <b>Status:</b>
                    <span class="status-pill ${
                        pickup.status === "Completed"
                            ? "status-cleaned"
                            : pickup.status === "Accepted"
                                ? "status-progress"
                                : "status-pending"
                    }">
                        ${escapeHTML(pickup.status)}
                    </span>
                </p>

                <div class="action-row">

                    ${pickup.status === "Requested" ? `
                        <button class="primary-button"
                                data-pickup-action="accept"
                                data-id="${pickup.id}">
                            Accept request
                        </button>
                    ` : ""}

                    ${pickup.status === "Accepted" ? `
                        <button class="primary-button"
                                data-pickup-action="complete"
                                data-id="${pickup.id}">
                            Mark pickup completed ✓
                        </button>
                    ` : ""}

                </div>

            </article>
        `).join("")}
    `;

    content.querySelectorAll("[data-pickup-action]").forEach(button => {
        button.addEventListener("click", async () => {
            if (currentRole !== "Collector") {
                toast("Switch to Collector mode first.");
                return;
            }

            const id = Number(button.dataset.id);

            const status =
                button.dataset.pickupAction === "accept"
                    ? "Accepted"
                    : "Completed";

            try {
                await apiRequest(`/pickups/${id}/status`, {
                    method: "PATCH",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ status })
                });

                await loadData();

                renderCollectorDashboard();

                toast(
                    status === "Accepted"
                        ? "Pickup request accepted!"
                        : "Household pickup completed!"
                );

            } catch (error) {
                console.error(error);
                toast(error.message);
            }
        });
    });
}

// INITIALIZE WEBSITE

async function init() {
    try {
        const auth = await apiRequest("/auth/me");
        currentUser = auth.user;
        currentRole = auth.user.role;
        updateRoleUI();
        await loadData();
        map.whenReady(() => setTimeout(() => map.invalidateSize(), 150));
    } catch (error) {
        window.location.href = "/login";
    }
}

init();
