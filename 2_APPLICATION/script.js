"use strict";

/* =====================================
   1. APPLICATION VARIABLES
===================================== */

const SEARCH_DELAY = 300; // delay before running the search (ms)

let currentLanguage = localStorage.getItem("expenseLanguage") || "fr";
let currentTheme = localStorage.getItem("expenseTheme") || "dark";
let currentUser = null;
let currentPageName = "dashboard";

// The data: arrays of objects
let transactions = [];
let budgets = [];
let goals = [];
let categories = [];

const authSection = document.getElementById("authSection");
const appShell = document.getElementById("appShell");
const authMessage = document.getElementById("authMessage");
const loginForm = document.getElementById("loginForm");
const registerForm = document.getElementById("registerForm");
const sidebar = document.getElementById("sidebar");
const menuButton = document.getElementById("menuButton");
const dashPeriod = document.getElementById("dashPeriod");
const dashType = document.getElementById("dashType");
const dashCategory = document.getElementById("dashCategory");


/* =====================================
   2. SMALL UTILITY FUNCTIONS
===================================== */

// Translates a key. Example: t("errLength", { n: 6 })
function t(key, values = {}) {
    let text = translations[currentLanguage][key] || key;

    for (const name of Object.keys(values)) {
        text = text.replace("{" + name + "}", () => values[name]);
    }
    return text;
}

function formatMoney(amount) {
    return Number(amount).toLocaleString("fr-MA", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }) + " DH";
}

// Protects against XSS flaws when using innerHTML
function escapeHTML(value) {
    return String(value)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
}

// Turns a Date object into text "2026-12-27"
function dateToText(date) {
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${date.getFullYear()}-${month}-${day}`;
}

function getToday() {
    return dateToText(new Date());
}

function createId() {
    return Date.now().toString() + Math.random().toString(16).slice(2);
}

// Creates the <option> tags from a list [[value, text], ...]
function optionsHTML(list, selectedValue = "") {
    return list.map(([value, text]) => {
        const selected = value === selectedValue ? "selected" : "";
        return `<option value="${escapeHTML(value)}" ${selected}>${escapeHTML(text)}</option>`;
    }).join("");
}

// True if the date falls within the period: all, day, week, month or year
function isInPeriod(dateText, period) {
    const today = getToday();

    if (period === "day") return dateText === today;
    if (period === "month") return dateText.slice(0, 7) === today.slice(0, 7);
    if (period === "year") return dateText.slice(0, 4) === today.slice(0, 4);

    if (period === "week") {
        const monday = new Date();
        const day = monday.getDay(); // Sunday = 0
        monday.setDate(monday.getDate() - (day === 0 ? 6 : day - 1));

        const sunday = new Date(monday);
        sunday.setDate(monday.getDate() + 6);

        return dateText >= dateToText(monday) && dateText <= dateToText(sunday);
    }
    return true;
}


/* =====================================
   3. MESSAGES (SweetAlert2)
   titleText displays plain text (title would accept HTML)
===================================== */

function showSuccess(message) {
    Swal.fire({ icon: "success", titleText: message, timer: 1800, showConfirmButton: false });
}

function showError(message) {
    Swal.fire({ icon: "error", titleText: message, confirmButtonText: t("close") });
}

// Opens a confirmation modal. Returns true if the user accepts.
async function askConfirmation(title, message, buttonText) {
    const result = await Swal.fire({
        icon: "warning",
        titleText: title,
        text: message,
        showCancelButton: true,
        confirmButtonText: buttonText,
        cancelButtonText: t("cancel"),
        confirmButtonColor: "#dc2626"
    });
    return result.isConfirmed;
}


/* =====================================
   4. LOCALSTORAGE AND INITIAL DATA
===================================== */

function loadData(key, defaultValue = []) {
    try {
        const data = JSON.parse(localStorage.getItem(key));
        return Array.isArray(data) ? data : defaultValue;
    } catch (error) {
        console.error("Lecture impossible :", error);
        return defaultValue;
    }
}

// Each account has its own data, so its own key
function getUserKey(type, userId = currentUser.id) {
    return `expense_${type}_${userId}`;
}

function saveData() {
    localStorage.setItem(getUserKey("transactions"), JSON.stringify(transactions));
    localStorage.setItem(getUserKey("budgets"), JSON.stringify(budgets));
    localStorage.setItem(getUserKey("goals"), JSON.stringify(goals));
    localStorage.setItem("categories", JSON.stringify(categories));
}

// data.json stores "2 months ago, on the 5th": so the demo always stays recent
function buildDate(monthsAgo, day) {
    const today = new Date();
    if (monthsAgo === 0) {
        day = Math.min(day, today.getDate());
    }
    return dateToText(new Date(today.getFullYear(), today.getMonth() - monthsAgo, day));
}

// Loads the initial data from the data.json file
async function fetchInitialData() {
    try {
        const response = await fetch("data.json");

        if (!response.ok) {
            throw new Error("data.json introuvable : " + response.status);
        }

        const data = await response.json();

        return {
            categories: data.categories,

            transactions: data.transactions.map(item => ({
                id: createId(),
                name: item.name,
                type: item.type,
                category: item.category,
                amount: item.amount,
                date: buildDate(item.monthsAgo, item.day),
                note: ""
            })),

            budgets: data.budgets.map(item => ({
                id: createId(),
                category: item.category,
                amount: item.amount,
                period: item.period
            })),

            goals: data.goals.map(item => ({
                id: createId(),
                name: item.name,
                target: item.target,
                saved: item.saved,
                deadline: buildDate(item.monthsAgo, item.day)
            }))
        };

    } catch (error) {
        // fetch() does not work if index.html is opened by double-click (file://)
        console.error("Données de départ non chargées :", error);

        return {
            categories: ["Food", "Transport", "Shopping", "Bills", "Salary", "Other"].map(convertCategory),
            transactions: [],
            budgets: [],
            goals: []
        };
    }
}

// The old version saved a category as plain text
function convertCategory(category) {
    if (typeof category !== "string") return category;

    let type = "expense";
    if (category === "Salary") type = "income";
    if (category === "Other") type = "both";

    return { id: category, name: category, type: type, description: "" };
}

async function loadCategories() {
    categories = loadData("categories").map(convertCategory);

    if (categories.length === 0) {
        const data = await fetchInitialData();
        categories = data.categories;
    }
}

async function loadCurrentUserData() {
    const isFirstVisit = localStorage.getItem(getUserKey("transactions")) === null;
    const isDemoAccount = currentUser.id.startsWith("default-");

    if (isFirstVisit && isDemoAccount) {
        const data = await fetchInitialData();
        transactions = data.transactions;
        budgets = data.budgets;
        goals = data.goals;
        saveData();
        return;
    }

    transactions = loadData(getUserKey("transactions"));
    budgets = loadData(getUserKey("budgets"));
    goals = loadData(getUserKey("goals"));
}


/* =====================================
   5. DATA CALCULATIONS
===================================== */

// Default categories are translated, others keep their name
function getCategoryLabel(categoryId) {
    const category = categories.find(item => item.id === categoryId);

    if (!category) return categoryId;
    return category.name === category.id ? t(category.id) : category.name;
}

function getCategoryOptions() {
    return categories.map(category => [category.id, getCategoryLabel(category.id)]);
}

function getPeriodOptions() {
    return [
        ["all", t("periodAll")],
        ["day", t("periodDay")],
        ["week", t("periodWeek")],
        ["month", t("periodMonth")],
        ["year", t("periodYear")]
    ];
}

function getTypeOptions() {
    return [["expense", t("expense")], ["income", t("income")]];
}

function sumAmounts(list) {
    return list.reduce((sum, item) => sum + item.amount, 0);
}

// Total spent for a budget, in the current month or year
function getSpent(budget) {
    return sumAmounts(transactions.filter(item =>
        item.type === "expense" &&
        item.category === budget.category &&
        isInPeriod(item.date, budget.period || "month")
    ));
}

function getBudgetStatus(budget) {
    return getSpent(budget) > budget.amount ? "exceeded" : "respected";
}

function getGoalStatus(goal) {
    return goal.saved >= goal.target ? "reached" : "ongoing";
}

// Looks in the data of ALL accounts, not only the logged-in one
function isCategoryUsed(category) {
    for (const user of getUsers()) {
        const userTransactions = loadData(getUserKey("transactions", user.id));
        const userBudgets = loadData(getUserKey("budgets", user.id));

        const found = userTransactions.concat(userBudgets)
            .find(item => item.category === category.id);

        if (found) return true;
    }
    return false;
}


/* =====================================
   6. EntityPage CLASS: A CRUD PAGE
   The same class serves all 5 entities. Each entity provides
   its configuration: fields, columns and filters.
===================================== */

class EntityPage {

    constructor(config) {
        this.config = config;
        this.element = document.getElementById("page-" + config.name);
        this.searchTimer = null;
        this.resetState();
        this.listenEvents();
    }

    // Resets search, filters, sorting and pagination
    resetState() {
        clearTimeout(this.searchTimer);
        this.search = "";
        this.filters = {};
        this.sortColumn = this.config.defaultSort;
        this.sortDirection = this.config.defaultDirection || "asc";
        this.currentPage = 1;
        this.rowsPerPage = 10;
        this.editingId = null;
    }

    canEdit() {
        return !this.config.adminOnly || isAdmin();
    }

    // --- READ: build the page ---

    render() {
        const name = this.config.name;
        const title = name.charAt(0).toUpperCase() + name.slice(1);
        this.formTitleKeys = { add: "add" + title, edit: "edit" + title };
        this.editingId = null;

        this.element.innerHTML = `
            <div class="page-heading">
                <h1>${t(name)}</h1>
                ${this.canEdit() ? `<button type="button" data-action="add">${t(this.formTitleKeys.add)}</button>` : ""}
            </div>

            <form class="panel entity-form" novalidate hidden>
                <h2></h2>
                <div class="form-grid">${this.config.fields.map(field => this.fieldHTML(field)).join("")}</div>
                <div class="form-actions">
                    <button type="submit">${t("save")}</button>
                    <button type="button" class="secondary-button" data-action="cancel">${t("cancel")}</button>
                </div>
            </form>

            <div class="panel">
                <div class="filters">
                    <label>
                        <span>${t("search")}</span>
                        <input type="search" class="search-input" value="${escapeHTML(this.search)}">
                    </label>
                    ${this.config.filters.map(filter => this.filterHTML(filter)).join("")}
                    <button type="button" class="secondary-button" data-action="resetFilters">${t("resetFilters")}</button>
                    <button type="button" class="secondary-button" data-action="export">${t("exportCSV")}</button>
                </div>

                <div class="table-container">
                    <table>
                        <thead><tr></tr></thead>
                        <tbody></tbody>
                    </table>
                </div>
                <p class="empty-message" hidden>${t("empty")}</p>

                <div class="pagination">
                    <label>
                        <span>${t("perPage")}</span>
                        <select class="page-size">
                            ${optionsHTML([["10", "10"], ["25", "25"], ["50", "50"]], String(this.rowsPerPage))}
                        </select>
                    </label>
                    <div class="page-controls">
                        <button type="button" data-action="previous">${t("previous")}</button>
                        <span class="page-info"></span>
                        <button type="button" data-action="next">${t("next")}</button>
                    </div>
                </div>
            </div>
        `;

        this.form = this.element.querySelector("form");
        this.displayRows();
    }

    // A form field with its label and its error placeholder
    fieldHTML(field) {
        const id = `${this.config.name}-${field.name}`;
        let input = `<input type="${field.type}" id="${id}" name="${field.name}">`;

        if (field.type === "number") {
            input = `<input type="number" id="${id}" name="${field.name}" min="${field.min}" step="0.01">`;
        }
        if (field.type === "select") {
            const options = [["", t("choose")]].concat(field.options());
            input = `<select id="${id}" name="${field.name}">${optionsHTML(options)}</select>`;
        }

        return `
            <div class="form-field">
                <label for="${id}">${t(field.label || field.name)}${field.required ? " *" : ""}</label>
                ${input}
                <small class="field-error" data-error="${field.name}" role="alert"></small>
            </div>
        `;
    }

    filterHTML(filter) {
        const options = filter.options();
        // The "period" filter already has its "all" choice
        const list = options[0][0] === "all" ? options : [["all", t("all")]].concat(options);

        return `
            <label>
                <span>${t(filter.name)}</span>
                <select data-filter="${filter.name}">${optionsHTML(list, this.filters[filter.name])}</select>
            </label>
        `;
    }

    // Search + filters + sorting
    getFilteredItems() {
        const search = this.search.toLowerCase().trim();

        const result = this.config.getItems().filter(item => {
            const text = this.config.columns.map(column => column.text(item)).join(" ").toLowerCase();

            // Keep the item if no filter rejects it
            const refused = this.config.filters.find(filter => {
                const value = this.filters[filter.name] || "all";
                return value !== "all" && !filter.test(item, value);
            });

            return text.includes(search) && !refused;
        });

        const column = this.config.columns.find(item => item.name === this.sortColumn);

        result.sort((a, b) => {
            const valueA = this.getSortValue(column, a);
            const valueB = this.getSortValue(column, b);

            const order = typeof valueA === "number"
                ? valueA - valueB
                : valueA.localeCompare(valueB, currentLanguage);

            return this.sortDirection === "asc" ? order : -order;
        });

        return result;
    }

    // Numbers are sorted with "value" and texts with "text"
    getSortValue(column, item) {
        return column.value ? column.value(item) : column.text(item);
    }

    // Displays the headers, the rows of the current page and the pagination
    displayRows() {
        const columns = this.config.columns.filter(column => !column.detailOnly);
        const items = this.getFilteredItems();
        const totalPages = Math.max(1, Math.ceil(items.length / this.rowsPerPage));

        this.currentPage = Math.min(this.currentPage, totalPages);
        const start = (this.currentPage - 1) * this.rowsPerPage;
        const pageItems = items.slice(start, start + this.rowsPerPage);

        this.element.querySelector("thead tr").innerHTML = columns.map(column => {
            let arrow = "↕";
            if (column.name === this.sortColumn) {
                arrow = this.sortDirection === "asc" ? "↑" : "↓";
            }
            return `<th><button type="button" class="sort-button" data-action="sort" data-column="${column.name}">${t(column.name)} ${arrow}</button></th>`;
        }).join("") + `<th>${t("actions")}</th>`;

        const tbody = this.element.querySelector("tbody");
        tbody.innerHTML = "";

        pageItems.forEach(item => {
            const row = document.createElement("tr");

            columns.forEach(column => {
                const cell = document.createElement("td");
                cell.textContent = column.text(item); // textContent: no XSS risk
                if (column.className) {
                    cell.classList.add(column.className(item));
                }
                row.appendChild(cell);
            });

            row.appendChild(this.createActionsCell(item));
            tbody.appendChild(row);
        });

        this.element.querySelector(".empty-message").hidden = items.length > 0;
        this.element.querySelector(".page-info").textContent = `${t("page")} ${this.currentPage} / ${totalPages}`;
        this.element.querySelector("[data-action='previous']").disabled = this.currentPage === 1;
        this.element.querySelector("[data-action='next']").disabled = this.currentPage === totalPages;
    }

    createActionsCell(item) {
        const cell = document.createElement("td");
        const actions = this.canEdit() ? ["details", "edit", "delete"] : ["details"];

        actions.forEach(action => {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = t(action);
            button.classList.add(action + "-button");
            button.setAttribute("data-action", action);
            button.setAttribute("data-id", item.id);
            cell.appendChild(button);
        });

        return cell;
    }

    // --- EVENTS: a single listener per type (delegation) ---

    listenEvents() {
        this.element.addEventListener("click", event => {
            const button = event.target.closest("[data-action]");
            if (!button) return;

            const id = button.getAttribute("data-id");

            switch (button.getAttribute("data-action")) {
                case "add": this.openForm(); break;
                case "edit": this.openForm(id); break;
                case "cancel": this.closeForm(); break;
                case "details": this.showDetails(id); break;
                case "delete": this.deleteItem(id); break;
                case "export": this.exportCSV(); break;
                case "sort": this.sortBy(button.getAttribute("data-column")); break;
                case "previous": this.currentPage--; this.displayRows(); break;
                case "next": this.currentPage++; this.displayRows(); break;
                case "resetFilters": this.resetState(); this.render(); break;
            }
        });

        // Live search with "debouncing":
        // wait until the user stops typing
        this.element.addEventListener("input", event => {
            if (!event.target.classList.contains("search-input")) return;

            clearTimeout(this.searchTimer);
            this.searchTimer = setTimeout(() => {
                this.search = event.target.value;
                this.currentPage = 1;
                this.displayRows();
            }, SEARCH_DELAY);
        });

        this.element.addEventListener("change", event => {
            const filterName = event.target.getAttribute("data-filter");

            if (filterName) {
                this.filters[filterName] = event.target.value;
            } else if (event.target.classList.contains("page-size")) {
                this.rowsPerPage = Number(event.target.value);
            } else {
                return;
            }
            this.currentPage = 1;
            this.displayRows();
        });

        this.element.addEventListener("submit", event => {
            event.preventDefault();
            this.saveForm();
        });
    }

    sortBy(columnName) {
        if (this.sortColumn === columnName) {
            this.sortDirection = this.sortDirection === "asc" ? "desc" : "asc";
        } else {
            this.sortColumn = columnName;
            this.sortDirection = "asc";
        }
        this.displayRows();
    }

    // --- CREATE AND UPDATE ---

    // Without an id: empty form. With an id: pre-filled form.
    openForm(id = null) {
        if (!this.canEdit()) {
            showError(t("errAdminOnly"));
            return;
        }

        const item = this.config.getItems().find(element => element.id === id);

        this.editingId = item ? item.id : null;
        this.form.reset();
        this.showFormErrors({});
        this.form.querySelector("h2").textContent = t(item ? this.formTitleKeys.edit : this.formTitleKeys.add);

        this.config.fields.forEach(field => {
            const input = this.form.elements[field.name];

            if (item && field.type !== "password") {
                input.value = item[field.name] === undefined ? (field.defaultValue || "") : item[field.name];
            } else if (field.type === "date") {
                input.value = getToday();
            } else {
                input.value = field.defaultValue || "";
            }
        });

        this.form.hidden = false;
        this.form.scrollIntoView({ behavior: "smooth", block: "center" });
        this.form.elements[this.config.fields[0].name].focus({ preventScroll: true });
    }

    closeForm() {
        this.editingId = null;
        this.form.hidden = true;
    }

    readForm() {
        const data = {};

        this.config.fields.forEach(field => {
            const value = this.form.elements[field.name].value.trim();
            data[field.name] = field.type === "number" && value !== "" ? Number(value) : value;
        });
        return data;
    }

    // Returns an object { field: message }. Empty object = all good.
    validate(data) {
        const errors = {};

        this.config.fields.forEach(field => {
            const value = data[field.name];
            const required = field.required || (field.requiredOnCreate && !this.editingId);

            if (value === "") {
                // A badly filled date or number field also gives an empty value
                if (required) errors[field.name] = t("errRequired");
            } else if (field.type === "number" && (!Number.isFinite(value) || value < field.min)) {
                errors[field.name] = t("errNumber", { n: field.min });
            } else if (field.type === "email" && !this.form.elements[field.name].checkValidity()) {
                errors[field.name] = t("errEmail");
            } else if (field.minLength && value.length < field.minLength) {
                errors[field.name] = t("errLength", { n: field.minLength });
            }
        });

        // Entity-specific rules (duplicates, logged-in account...)
        if (Object.keys(errors).length === 0 && this.config.check) {
            return this.config.check(data, this.editingId);
        }
        return errors;
    }

    showFormErrors(errors) {
        this.config.fields.forEach(field => {
            const message = errors[field.name] || "";
            this.form.querySelector(`[data-error="${field.name}"]`).textContent = message;
            this.form.elements[field.name].classList.toggle("invalid", message !== "");
        });
    }

    async saveForm() {
        const id = this.editingId;
        let data = this.readForm();
        const errors = this.validate(data);

        this.showFormErrors(errors);
        if (Object.keys(errors).length > 0) return;

        try {
            // Some entities prepare the data (e.g. password hash)
            if (this.config.prepare) {
                data = await this.config.prepare(data);
            }

            const items = this.config.getItems();

            if (id) {
                // Object.assign merges the old object with the new values
                this.config.setItems(items.map(item => item.id === id ? Object.assign({}, item, data) : item));
            } else {
                const newItem = Object.assign({ id: createId(), createdAt: getToday() }, data);
                this.config.setItems(items.concat([newItem]));
            }

            const savedItem = Object.assign({ id: id }, data);
            this.closeForm();
            this.displayRows();
            showSuccess(t(id ? "updated" : "created", { name: this.config.getLabel(savedItem) }));

        } catch (error) {
            console.error("Enregistrement impossible :", error);
            showError(t("loginError"));
        }
    }

    // --- VIEW DETAILS ---

    showDetails(id) {
        const item = this.config.getItems().find(element => element.id === id);
        if (!item) return;

        const lines = this.config.columns.map(column =>
            `<dt>${t(column.name)}</dt><dd>${escapeHTML(column.text(item) || "-")}</dd>`
        ).join("");

        Swal.fire({
            titleText: this.config.getLabel(item),
            html: `<dl class="details-list">${lines}</dl>`,
            confirmButtonText: t("close")
        });
    }

    // --- DELETE ---

    async deleteItem(id) {
        const item = this.config.getItems().find(element => element.id === id);
        if (!item || !this.canEdit()) return;

        const problem = this.config.checkDelete ? this.config.checkDelete(item) : "";
        if (problem) {
            showError(problem);
            return;
        }

        const name = this.config.getLabel(item);
        const accepted = await askConfirmation(t("deleteTitle"), t("deleteQuestion", { name: name }), t("delete"));
        if (!accepted) return;

        this.config.setItems(this.config.getItems().filter(element => element.id !== id));
        if (this.config.afterDelete) this.config.afterDelete(item);

        if (this.editingId === id) this.closeForm();
        this.displayRows();
        showSuccess(t("deleted", { name: name }));
    }

    // --- CSV EXPORT ---

    exportCSV() {
        const items = this.getFilteredItems();

        if (items.length === 0) {
            showError(t("errNothingToExport"));
            return;
        }

        const columns = this.config.columns;
        const rows = [columns.map(column => t(column.name))];

        items.forEach(item => {
            rows.push(columns.map(column => this.getSortValue(column, item)));
        });

        const content = rows.map(row =>
            row.map(value => `"${String(value).replace(/"/g, '""')}"`).join(";")
        ).join("\n");

        // \uFEFF helps Excel read accents and Arabic
        const file = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(file);
        link.download = this.config.name + ".csv";
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(link.href);
    }
}


/* =====================================
   7. CONFIGURATION OF THE 5 ENTITIES
   text  : what is displayed
   value : the real value, to sort and export numbers
===================================== */

const pages = {

    transactions: new EntityPage({
        name: "transactions",
        defaultSort: "date",
        defaultDirection: "desc",
        getItems: () => transactions,
        setItems: list => { transactions = list; saveData(); },
        getLabel: item => item.name,
        fields: [
            { name: "name", type: "text", required: true, minLength: 2 },
            { name: "type", type: "select", required: true, defaultValue: "expense", options: getTypeOptions },
            { name: "category", type: "select", required: true, options: getCategoryOptions },
            { name: "amount", type: "number", required: true, min: 0.01 },
            { name: "date", type: "date", required: true },
            { name: "note", type: "text" }
        ],
        columns: [
            { name: "name", text: item => item.name },
            { name: "type", text: item => t(item.type), className: item => item.type + "-text" },
            { name: "category", text: item => getCategoryLabel(item.category) },
            { name: "amount", text: item => formatMoney(item.amount), value: item => item.amount, className: item => item.type + "-text" },
            { name: "date", text: item => item.date },
            { name: "note", text: item => item.note || "", detailOnly: true }
        ],
        filters: [
            { name: "period", options: getPeriodOptions, test: (item, value) => isInPeriod(item.date, value) },
            { name: "type", options: getTypeOptions, test: (item, value) => item.type === value },
            { name: "category", options: getCategoryOptions, test: (item, value) => item.category === value }
        ]
    }),

    budgets: new EntityPage({
        name: "budgets",
        defaultSort: "category",
        getItems: () => budgets,
        setItems: list => { budgets = list; saveData(); },
        getLabel: item => getCategoryLabel(item.category),
        fields: [
            { name: "category", type: "select", required: true, options: getCategoryOptions },
            { name: "amount", type: "number", required: true, min: 0.01 },
            { name: "period", type: "select", required: true, defaultValue: "month", options: () => [["month", t("monthly")], ["year", t("yearly")]] }
        ],
        columns: [
            { name: "category", text: item => getCategoryLabel(item.category) },
            { name: "amount", text: item => formatMoney(item.amount), value: item => item.amount },
            { name: "period", text: item => t(item.period === "year" ? "yearly" : "monthly") },
            { name: "spent", text: item => formatMoney(getSpent(item)), value: getSpent },
            { name: "status", text: item => t(getBudgetStatus(item)), className: item => getBudgetStatus(item) + "-text" }
        ],
        filters: [
            { name: "period", options: () => [["month", t("monthly")], ["year", t("yearly")]], test: (item, value) => (item.period || "month") === value },
            { name: "status", options: () => [["respected", t("respected")], ["exceeded", t("exceeded")]], test: (item, value) => getBudgetStatus(item) === value }
        ],
        check: (data, id) => {
            const duplicate = budgets.find(item =>
                item.id !== id &&
                item.category === data.category &&
                (item.period || "month") === data.period
            );
            return duplicate ? { category: t("errBudgetExists") } : {};
        }
    }),

    categories: new EntityPage({
        name: "categories",
        adminOnly: true,
        defaultSort: "name",
        getItems: () => categories,
        setItems: list => { categories = list; saveData(); },
        getLabel: item => item.id ? getCategoryLabel(item.id) : item.name,
        fields: [
            { name: "name", type: "text", required: true, minLength: 2 },
            { name: "type", type: "select", required: true, defaultValue: "expense", options: () => getTypeOptions().concat([["both", t("both")]]) },
            { name: "description", type: "text" }
        ],
        columns: [
            { name: "name", text: item => getCategoryLabel(item.id) },
            { name: "type", text: item => t(item.type) },
            { name: "usage", text: item => t(isCategoryUsed(item) ? "used" : "unused") },
            { name: "description", text: item => item.description || "", detailOnly: true }
        ],
        filters: [
            { name: "type", options: () => getTypeOptions().concat([["both", t("both")]]), test: (item, value) => item.type === value },
            { name: "usage", options: () => [["used", t("used")], ["unused", t("unused")]], test: (item, value) => isCategoryUsed(item) === (value === "used") }
        ],
        check: (data, id) => {
            const name = data.name.toLowerCase();
            const duplicate = categories.find(item =>
                item.id !== id &&
                (item.name.toLowerCase() === name || getCategoryLabel(item.id).toLowerCase() === name)
            );
            return duplicate ? { name: t("errCategoryExists") } : {};
        },
        checkDelete: item => isCategoryUsed(item) ? t("errCategoryUsed") : ""
    }),

    goals: new EntityPage({
        name: "goals",
        defaultSort: "deadline",
        getItems: () => goals,
        setItems: list => { goals = list; saveData(); },
        getLabel: item => item.name,
        fields: [
            { name: "name", type: "text", required: true, minLength: 2 },
            { name: "target", type: "number", required: true, min: 1 },
            { name: "saved", type: "number", required: true, min: 0, defaultValue: "0" },
            { name: "deadline", type: "date", required: true }
        ],
        columns: [
            { name: "name", text: item => item.name },
            { name: "target", text: item => formatMoney(item.target), value: item => item.target },
            { name: "saved", text: item => formatMoney(item.saved), value: item => item.saved },
            { name: "progress", text: item => Math.floor(item.saved / item.target * 100) + " %", value: item => Math.floor(item.saved / item.target * 100) },
            { name: "deadline", text: item => item.deadline },
            { name: "status", text: item => t(getGoalStatus(item)), className: item => getGoalStatus(item) + "-text" }
        ],
        filters: [
            { name: "status", options: () => [["ongoing", t("ongoing")], ["reached", t("reached")]], test: (item, value) => getGoalStatus(item) === value },
            { name: "deadline", options: () => [["upcoming", t("upcoming")], ["past", t("past")]], test: (item, value) => (item.deadline < getToday()) === (value === "past") }
        ]
    }),

    users: new EntityPage({
        name: "users",
        adminOnly: true,
        defaultSort: "name",
        getItems: getUsers,
        setItems: list => { saveUsers(list); refreshCurrentUser(); },
        getLabel: item => item.name,
        fields: [
            { name: "name", type: "text", required: true, minLength: 2 },
            { name: "email", type: "email", required: true },
            { name: "password", label: "newPassword", type: "password", requiredOnCreate: true, minLength: 6 },
            { name: "role", type: "select", required: true, defaultValue: "user", options: () => [["user", t("user")], ["admin", t("admin")]] },
            { name: "status", type: "select", required: true, defaultValue: "active", options: () => [["active", t("active")], ["inactive", t("inactive")]] }
        ],
        columns: [
            { name: "name", text: item => item.name },
            { name: "email", text: item => item.email },
            { name: "role", text: item => t(item.role) },
            { name: "status", text: item => t(item.status), className: item => item.status + "-text" },
            { name: "createdAt", text: item => item.createdAt || "", detailOnly: true }
        ],
        filters: [
            { name: "role", options: () => [["user", t("user")], ["admin", t("admin")]], test: (item, value) => item.role === value },
            { name: "status", options: () => [["active", t("active")], ["inactive", t("inactive")]], test: (item, value) => item.status === value }
        ],
        check: (data, id) => {
            const email = data.email.toLowerCase();

            if (getUsers().find(user => user.id !== id && user.email === email)) {
                return { email: t("errEmailExists") };
            }
            // The logged-in admin stays admin and active: so there is always one left
            if (id === currentUser.id && (data.role !== "admin" || data.status !== "active")) {
                return { role: t("errOwnAccount") };
            }
            return {};
        },
        // The password is never saved, only its hash
        prepare: async data => {
            const user = { name: data.name, email: data.email.toLowerCase(), role: data.role, status: data.status };
            if (data.password === "") return user;
            return Object.assign(user, await createPasswordData(data.password));
        },
        checkDelete: item => item.id === currentUser.id ? t("errOwnAccount") : "",
        afterDelete: item => {
            ["transactions", "budgets", "goals"].forEach(type => {
                localStorage.removeItem(getUserKey(type, item.id));
            });
        }
    })
};


/* =====================================
   8. DASHBOARD: KPIs AND CHARTS
===================================== */

const COLORS = ["#6366f1", "#22c55e", "#f59e0b", "#ef4444", "#06b6d4", "#a855f7", "#ec4899", "#84cc16"];
const charts = {};

function fillDashboardFilters() {
    const all = [["all", t("all")]];

    dashPeriod.innerHTML = optionsHTML(getPeriodOptions(), dashPeriod.value);
    dashType.innerHTML = optionsHTML(all.concat(getTypeOptions()), dashType.value);
    dashCategory.innerHTML = optionsHTML(all.concat(getCategoryOptions()), dashCategory.value);
}

function getDashboardTransactions() {
    return transactions.filter(item =>
        isInPeriod(item.date, dashPeriod.value) &&
        (dashType.value === "all" || item.type === dashType.value) &&
        (dashCategory.value === "all" || item.category === dashCategory.value)
    );
}

function updateDashboard() {
    const data = getDashboardTransactions();
    updateStatistics(data);
    updateCharts(data);
}

function updateStatistics(data) {
    const expenseList = data.filter(item => item.type === "expense");
    const totalExpenses = sumAmounts(expenseList);
    const totalIncome = sumAmounts(data.filter(item => item.type === "income"));
    const balance = totalIncome - totalExpenses;

    // Avoid divisions by zero
    const average = expenseList.length > 0 ? totalExpenses / expenseList.length : 0;
    const savingsRate = totalIncome > 0 ? balance / totalIncome * 100 : 0;

    const exceeded = budgets.filter(item => getBudgetStatus(item) === "exceeded").length;
    const reached = goals.filter(item => getGoalStatus(item) === "reached").length;

    const balanceElement = document.getElementById("balance");
    balanceElement.textContent = formatMoney(balance);
    balanceElement.style.color = balance >= 0 ? "var(--green)" : "var(--red)";

    document.getElementById("income").textContent = formatMoney(totalIncome);
    document.getElementById("expenses").textContent = formatMoney(totalExpenses);
    document.getElementById("totalTransactions").textContent = data.length;
    document.getElementById("averageExpense").textContent = formatMoney(average);
    document.getElementById("savingsRate").textContent = savingsRate.toFixed(1) + " %";
    document.getElementById("exceededBudgets").textContent = `${exceeded} / ${budgets.length}`;
    document.getElementById("reachedGoals").textContent = `${reached} / ${goals.length}`;
}

// Total per category, without the zero categories
function getTotalsByCategory(data, type) {
    return categories
        .map(category => ({
            label: getCategoryLabel(category.id),
            total: sumAmounts(data.filter(item => item.type === type && item.category === category.id))
        }))
        .filter(item => item.total > 0);
}

// Destroys the old chart and draws the new one
function drawChart(id, type, labels, datasets) {
    const style = getComputedStyle(document.body);
    const textColor = style.getPropertyValue("--text").trim();
    const lineColor = style.getPropertyValue("--border").trim();

    const options = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: textColor } } }
    };

    if (type === "bar" || type === "line") {
        options.scales = {
            x: { ticks: { color: textColor }, grid: { color: lineColor } },
            y: { beginAtZero: true, ticks: { color: textColor }, grid: { color: lineColor } }
        };
    }
    if (type === "radar") {
        options.scales = {
            r: {
                beginAtZero: true,
                ticks: { color: textColor, backdropColor: "transparent" },
                grid: { color: lineColor },
                angleLines: { color: lineColor },
                pointLabels: { color: textColor }
            }
        };
    }

    if (charts[id]) charts[id].destroy();

    charts[id] = new Chart(document.getElementById(id), {
        type: type,
        data: { labels: labels, datasets: datasets },
        options: options
    });
}

function updateCharts(data) {
    const expenseTotals = getTotalsByCategory(data, "expense");
    const incomeTotals = getTotalsByCategory(data, "income");
    const expenseLabels = expenseTotals.map(item => item.label);
    const expenseValues = expenseTotals.map(item => item.total);

    // 1. Doughnut
    drawChart("expenseChart", "doughnut", expenseLabels, [
        { data: expenseValues, backgroundColor: COLORS }
    ]);

    // 2. Pie
    drawChart("incomeChart", "pie", incomeTotals.map(item => item.label), [
        { data: incomeTotals.map(item => item.total), backgroundColor: COLORS }
    ]);

    // 3. Bar
    drawChart("comparisonChart", "bar", [t("incomes"), t("expenses")], [{
        label: t("amount"),
        data: [
            sumAmounts(data.filter(item => item.type === "income")),
            sumAmounts(data.filter(item => item.type === "expense"))
        ],
        backgroundColor: ["#22c55e", "#ef4444"]
    }]);

    // 4. Line: the last 6 months
    const monthLabels = [];
    const monthIncomes = [];
    const monthExpenses = [];
    const today = new Date();

    for (let i = 5; i >= 0; i--) {
        const date = new Date(today.getFullYear(), today.getMonth() - i, 1);
        const month = dateToText(date).slice(0, 7); // example: "2026-12"
        const monthData = data.filter(item => item.date.slice(0, 7) === month);

        monthLabels.push(date.toLocaleDateString(currentLanguage, { month: "short", year: "2-digit" }));
        monthIncomes.push(sumAmounts(monthData.filter(item => item.type === "income")));
        monthExpenses.push(sumAmounts(monthData.filter(item => item.type === "expense")));
    }

    drawChart("monthlyChart", "line", monthLabels, [
        { label: t("incomes"), data: monthIncomes, borderColor: "#22c55e", tension: 0.3 },
        { label: t("expenses"), data: monthExpenses, borderColor: "#ef4444", tension: 0.3 }
    ]);

    // 5. Radar
    drawChart("radarChart", "radar", expenseLabels, [{
        label: t("expenses"),
        data: expenseValues,
        borderColor: "#6366f1",
        backgroundColor: "rgba(99, 102, 241, 0.25)"
    }]);
}

[dashPeriod, dashType, dashCategory].forEach(select => {
    select.addEventListener("change", updateDashboard);
});

document.getElementById("resetData").addEventListener("click", async () => {
    const accepted = await askConfirmation(t("resetData"), t("resetQuestion"), t("confirm"));
    if (!accepted) return;

    const data = await fetchInitialData();

    // The initial data uses these categories: restore the missing ones
    data.categories.forEach(category => {
        if (!categories.find(item => item.id === category.id)) categories.push(category);
    });

    transactions = data.transactions;
    budgets = data.budgets;
    goals = data.goals;
    saveData();
    showAppPage("dashboard");
    showSuccess(t("resetDone"));
});


/* =====================================
   9. NAVIGATION, LANGUAGE AND THEME
===================================== */

function showAppPage(name) {
    if (name === "users" && !isAdmin()) {
        showError(t("errAdminOnly"));
        return;
    }

    currentPageName = name;

    document.querySelectorAll(".page").forEach(page => {
        page.hidden = page.id !== "page-" + name;
    });

    document.querySelectorAll(".nav-button").forEach(button => {
        const isCurrent = button.getAttribute("data-page") === name;
        button.classList.toggle("active", isCurrent);
        if (isCurrent) button.setAttribute("aria-current", "page");
        else button.removeAttribute("aria-current");
    });

    closeMenu();

    if (name === "dashboard") {
        fillDashboardFilters();
        updateDashboard();
    } else {
        pages[name].render();
    }
}

document.getElementById("mainMenu").addEventListener("click", event => {
    const button = event.target.closest(".nav-button");
    if (button) showAppPage(button.getAttribute("data-page"));
});

// Responsive menu: the button opens and closes the sidebar
function closeMenu() {
    sidebar.classList.remove("open");
    menuButton.setAttribute("aria-expanded", "false");
}

menuButton.addEventListener("click", () => {
    sidebar.classList.toggle("open");
    menuButton.setAttribute("aria-expanded", String(sidebar.classList.contains("open")));
});

function applyLanguage(language) {
    currentLanguage = translations[language] ? language : "fr";
    localStorage.setItem("expenseLanguage", currentLanguage);

    document.documentElement.lang = currentLanguage;
    document.documentElement.dir = currentLanguage === "ar" ? "rtl" : "ltr";

    // All HTML texts that have a data-i18n attribute
    document.querySelectorAll("[data-i18n]").forEach(element => {
        element.textContent = t(element.getAttribute("data-i18n"));
    });

    document.querySelectorAll(".language-select").forEach(select => {
        select.value = currentLanguage;
    });

    authMessage.textContent = "";

    if (currentUser) {
        showUserInfo();
        showAppPage(currentPageName);
    }
}

document.querySelectorAll(".language-select").forEach(select => {
    select.addEventListener("change", event => applyLanguage(event.target.value));
});

function applyTheme(theme) {
    currentTheme = theme;
    localStorage.setItem("expenseTheme", theme);
    document.body.classList.toggle("light", theme === "light");
    document.querySelector("#themeButton i").className = theme === "light" ? "bi bi-moon-stars" : "bi bi-sun";

    // Chart colors depend on the theme
    if (currentUser && currentPageName === "dashboard") updateDashboard();
}

document.getElementById("themeButton").addEventListener("click", () => {
    applyTheme(currentTheme === "light" ? "dark" : "light");
});


/* =====================================
   10. ACCOUNTS AND PASSWORDS
===================================== */

function getUsers() {
    // Accounts from the old version have no status: they are active
    return loadData("expenseUsers").map(user => Object.assign({ status: "active" }, user));
}

function saveUsers(users) {
    localStorage.setItem("expenseUsers", JSON.stringify(users));
}

function isAdmin() {
    return currentUser !== null && currentUser.role === "admin";
}

// Turns the password into a hash: a computation that cannot be reversed
async function hashPassword(password, salt) {
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);

    const hash = await crypto.subtle.deriveBits(
        { name: "PBKDF2", salt: salt, iterations: 120000, hash: "SHA-256" },
        key,
        256
    );

    return Array.from(new Uint8Array(hash))
        .map(byte => byte.toString(16).padStart(2, "0"))
        .join("");
}

// The salt is random: two identical passwords have different hashes
async function createPasswordData(password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    return {
        salt: btoa(String.fromCharCode(...salt)),
        passwordHash: await hashPassword(password, salt)
    };
}

async function isPasswordCorrect(user, password) {
    const salt = Uint8Array.from(atob(user.salt), character => character.charCodeAt(0));
    return await hashPassword(password, salt) === user.passwordHash;
}

// Creates the two accounts required by the assignment, only once
async function seedDefaultAccounts() {
    if (localStorage.getItem("expenseDefaultAccountsSeeded") === "true") return;

    const users = getUsers();
    const defaults = [
        { name: "Admin", email: "admin@app.com", password: "admin123", role: "admin" },
        { name: "User", email: "user@app.com", password: "user123", role: "user" }
    ];

    for (const account of defaults) {
        if (users.find(user => user.email === account.email)) continue;

        const passwordData = await createPasswordData(account.password);
        users.push(Object.assign({
            id: "default-" + account.role,
            name: account.name,
            email: account.email,
            role: account.role,
            status: "active",
            createdAt: getToday()
        }, passwordData));
    }

    saveUsers(users);
    localStorage.setItem("expenseDefaultAccountsSeeded", "true");
}


/* =====================================
   11. LOGIN, REGISTRATION, LOGOUT
===================================== */

function showAuthMessage(key, isSuccess = false, values = {}) {
    authMessage.textContent = t(key, values);
    authMessage.style.color = isSuccess ? "var(--green)" : "var(--red)";
}

function showAuthForm(formName) {
    const isLogin = formName === "login";
    loginForm.hidden = !isLogin;
    registerForm.hidden = isLogin;
    document.getElementById("loginSwitch").hidden = !isLogin;
    document.getElementById("registerSwitch").hidden = isLogin;
    authMessage.textContent = "";
}

document.getElementById("showRegister").addEventListener("click", () => showAuthForm("register"));
document.getElementById("showLogin").addEventListener("click", () => showAuthForm("login"));

function showUserInfo() {
    document.getElementById("currentUserInfo").textContent = `${currentUser.name} (${t(currentUser.role)})`;
}

// If the admin edits their own account, update the displayed name
function refreshCurrentUser() {
    const user = getUsers().find(item => item.id === currentUser.id);
    currentUser = { id: user.id, name: user.name, role: user.role };
    showUserInfo();
}

async function openSession(user) {
    currentUser = { id: user.id, name: user.name, role: user.role };
    localStorage.setItem("expenseCurrentUser", user.id); // the session

    await loadCurrentUserData();

    // Each session starts with empty filters
    Object.values(pages).forEach(page => page.resetState());
    dashPeriod.innerHTML = dashType.innerHTML = dashCategory.innerHTML = "";

    authSection.hidden = true;
    appShell.hidden = false;
    document.getElementById("usersNavButton").hidden = !isAdmin();
    showUserInfo();
    showAppPage("dashboard");
}

loginForm.addEventListener("submit", async event => {
    event.preventDefault();

    const emailInput = document.getElementById("loginEmail");
    const email = emailInput.value.trim().toLowerCase();
    const password = document.getElementById("loginPassword").value;

    if (email === "" || password === "") return showAuthMessage("errRequired");
    if (!emailInput.checkValidity()) return showAuthMessage("errEmail");

    try {
        const user = getUsers().find(item => item.email === email);

        if (!user || !await isPasswordCorrect(user, password)) return showAuthMessage("loginWrong");
        if (user.status !== "active") return showAuthMessage("loginInactive");

        loginForm.reset();
        authMessage.textContent = "";
        await openSession(user);

    } catch (error) {
        console.error("Connexion impossible :", error);
        showAuthMessage("loginError");
    }
});

registerForm.addEventListener("submit", async event => {
    event.preventDefault();

    const emailInput = document.getElementById("registerEmail");
    const name = document.getElementById("registerName").value.trim();
    const email = emailInput.value.trim().toLowerCase();
    const password = document.getElementById("registerPassword").value;
    const confirmation = document.getElementById("confirmPassword").value;
    const users = getUsers();

    if (name === "" || email === "" || password === "") return showAuthMessage("errRequired");
    if (!emailInput.checkValidity()) return showAuthMessage("errEmail");
    if (password.length < 6) return showAuthMessage("errLength", false, { n: 6 });
    if (password !== confirmation) return showAuthMessage("passwordsDifferent");
    if (users.find(user => user.email === email)) return showAuthMessage("errEmailExists");

    try {
        const passwordData = await createPasswordData(password);

        users.push(Object.assign({
            id: createId(),
            name: name,
            email: email,
            role: "user",
            status: "active",
            createdAt: getToday()
        }, passwordData));
        saveUsers(users);

        registerForm.reset();
        showAuthForm("login");
        document.getElementById("loginEmail").value = email;
        showAuthMessage("accountCreated", true);

    } catch (error) {
        console.error("Inscription impossible :", error);
        showAuthMessage("loginError");
    }
});

document.getElementById("logoutButton").addEventListener("click", async () => {
    const accepted = await askConfirmation(t("logout"), t("logoutQuestion"), t("logout"));
    if (!accepted) return;

    localStorage.removeItem("expenseCurrentUser");
    currentUser = null;
    transactions = [];
    budgets = [];
    goals = [];

    // Clear the pages: the next user sees nothing from the previous one
    Object.values(pages).forEach(page => { page.element.innerHTML = ""; });

    appShell.hidden = true;
    authSection.hidden = false;
    showAuthForm("login");
});


/* =====================================
   12. STARTUP
===================================== */

async function startApp() {
    applyTheme(currentTheme);
    applyLanguage(currentLanguage);

    try {
        await loadCategories();
        await seedDefaultAccounts();

        // Saved session: log the user back in
        const savedId = localStorage.getItem("expenseCurrentUser");
        const user = getUsers().find(item => item.id === savedId);

        if (user && user.status === "active") {
            await openSession(user);
        }
    } catch (error) {
        console.error("Démarrage impossible :", error);
        showAuthMessage("loginError");
    }
}

startApp();
