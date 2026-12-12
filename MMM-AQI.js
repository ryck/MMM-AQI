/* MagicMirror²
 * Module: MMM-AQI
 * By Ricardo Gonzalez https://github.com/ryck/MMM-AQI
 * MIT Licensed.
 */

Module.register("MMM-AQI", {
	defaults: {
		token: "",
		city: "here",
		iaqi: true,
		updateInterval: 30 * 60 * 1000, // Every half hour
		overrideCityDisplayName: null,
		initialLoadDelay: 0, // No delay
		animationSpeed: 1000, // One second
		debug: false,
		showLastUpdate: true,
		maxEntries: 10, // Maximum IAQI entries to show
		units: "metric", // metric or imperial
		weather: false, // Show weather data (temperature, humidity, pressure, wind)
	},

	// Module state
	loaded: false,
	result: null,
	updateTimer: null,
	suspended: false,

	// AQI level definitions
	aqiLevels: [
		{ min: 0, max: 50, class: "good", icon: "\uf041", name: "GOOD" },
		{ min: 51, max: 100, class: "moderate", icon: "\uf062", name: "MODERATE" },
		{
			min: 101,
			max: 150,
			class: "unhealthy-sensitive",
			icon: "\uf074",
			name: "UNHEALTHY_SENSITIVE",
		},
		{
			min: 151,
			max: 200,
			class: "unhealthy",
			icon: "\uf074",
			name: "UNHEALTHY",
		},
		{
			min: 201,
			max: 300,
			class: "very-unhealthy",
			icon: "\uf074",
			name: "VERY_UNHEALTHY",
		},
		{
			min: 301,
			max: Infinity,
			class: "hazardous",
			icon: "\uf071",
			name: "HAZARDOUS",
		},
	],

	start() {
		Log.info(`Starting module: ${this.name}`);

		// Validate configuration
		if (!this.validateConfig()) {
			return;
		}

		this.initializeModule();
		this.scheduleUpdate(this.config.initialLoadDelay);
	},

	/**
	 * Validates the module configuration
	 * @returns {boolean} True if config is valid
	 */
	validateConfig() {
		const errors = [];

		if (!this.config.token || this.config.token.trim() === "") {
			errors.push(this.translate("CONFIG_ERROR_NO_TOKEN"));
		}

		if (!this.config.city || this.config.city.trim() === "") {
			errors.push(this.translate("CONFIG_ERROR_NO_CITY"));
		}

		if (this.config.updateInterval < 60000) {
			errors.push(this.translate("CONFIG_ERROR_UPDATE_INTERVAL"));
		}

		if (errors.length > 0) {
			Log.error(`${this.name} configuration errors:`, errors);
			this.result = {
				error: true,
				message: errors.join(". "),
				timestamp: this.formatTimestamp(),
			};
			this.updateDom();
			return false;
		}

		return true;
	},

	/**
	 * Initialize module properties
	 */
	initializeModule() {
		this.apiBase = `https://api.waqi.info/feed/${encodeURIComponent(this.config.city.trim())}/`;
		this.url = this.apiBase + this.getParams();

		if (this.config.debug) {
			Log.info(`${this.name} API URL:`, this.apiBase);
		}
	},

	/**
	 * Request AQI data update
	 */
	updateAQI() {
		if (this.suspended) {
			this.scheduleUpdate();
			return;
		}

		this.sendSocketNotification("GET_AQI", {
			url: this.url,
			identifier: this.identifier,
			debug: this.config.debug,
		});
	},

	/**
	 * Get AQI level information for a given value
	 * @param {number|string} aqi - AQI value (WAQI returns "-" when a station has no data)
	 * @returns {object|null} Level information, or null for non-numeric values
	 */
	getAQILevel(aqi) {
		const value = Number(aqi);
		if (aqi === "" || aqi === null || !Number.isFinite(value)) {
			return null;
		}
		// Compare upper bounds only, so decimals between bands (e.g. 50.5) land in the next band
		return (
			this.aqiLevels.find((level) => value <= level.max) ||
			this.aqiLevels[this.aqiLevels.length - 1]
		);
	},

	getStyles() {
		return ["MMM-AQI.css", "weather-icons.css"];
	},

	/**
	 * Format the current time using the MagicMirror locale
	 * @returns {string} Localized date and time
	 */
	formatTimestamp() {
		return new Date().toLocaleString(this.getLocale(), {
			dateStyle: "long",
			timeStyle: "short",
		});
	},

	/**
	 * MagicMirror² leaves `locale` free-form: skip empty or invalid values (e.g. "", "en_GB")
	 * instead of letting Intl throw a RangeError
	 * @returns {string|undefined} A locale Intl accepts, or undefined for the system default
	 */
	getLocale() {
		for (const candidate of [config.locale, config.language]) {
			const locale = String(candidate ?? "").replace(/_/g, "-");
			try {
				if (locale && Intl.DateTimeFormat.supportedLocalesOf(locale).length) {
					return locale;
				}
			} catch {
				// invalid tag, try the next candidate
			}
		}
		return undefined;
	},

	getTranslations() {
		return {
			en: "translations/en.json",
			de: "translations/de.json",
			es: "translations/es.json",
			fr: "translations/fr.json",
		};
	},

	getHeader() {
		if (!this.loaded || !this.result?.data) {
			return this.data.header;
		}

		const city =
			this.config.overrideCityDisplayName ?? this.result.data.city?.name;
		return this.data.header || `${this.translate("AQI")} - ${city}`;
	},

	getDom() {
		const wrapper = document.createElement("div");
		wrapper.className = "mmm-aqi-wrapper";

		// Show configuration errors
		if (this.result?.error) {
			return this.createErrorElement(this.result.message);
		}

		// Show loading state
		if (!this.loaded) {
			return this.createLoadingElement();
		}

		// Show data or API errors
		if (!this.result?.data) {
			const errorMsg =
				this.result?.message || this.translate("NO_DATA_AVAILABLE");
			return this.createErrorElement(errorMsg);
		}

		// Create main content
		return this.createMainContent(wrapper);
	},

	/**
	 * Create error display element
	 * @param {string} message - Error message
	 * @returns {HTMLElement} Error element
	 */
	createErrorElement(message) {
		const wrapper = document.createElement("div");
		wrapper.textContent = message;
		wrapper.className = "dimmed light small";
		return wrapper;
	},

	/**
	 * Create loading display element
	 * @returns {HTMLElement} Loading element
	 */
	createLoadingElement() {
		const wrapper = document.createElement("div");
		wrapper.textContent = this.translate("LOADING");
		wrapper.className = "dimmed light small";
		return wrapper;
	},

	/**
	 * Create main content display
	 * @param {HTMLElement} wrapper - Container element
	 * @returns {HTMLElement} Main content element
	 */
	createMainContent(wrapper) {
		const table = document.createElement("table");

		// Add main AQI row
		this.addMainAQIRow(table);

		// Add individual air quality indicators and weather data
		if (this.result.data.iaqi) {
			this.addIAQIRows(table);
		}

		// Add last update time
		if (this.config.showLastUpdate && this.result.timestamp) {
			this.addLastUpdateRow(table);
		}

		wrapper.appendChild(table);
		return wrapper;
	},

	/**
	 * Add main AQI data row
	 * @param {HTMLElement} table - Table element
	 */
	addMainAQIRow(table) {
		const aqi = this.result.data.aqi;
		const level = this.getAQILevel(aqi);
		const levelClass = level?.class ?? "dimmed";
		const city =
			this.config.overrideCityDisplayName ?? this.result.data.city?.name;

		const row = document.createElement("tr");

		// City cell with icon
		const cityCell = document.createElement("td");
		cityCell.className = `city ${levelClass}`;
		if (level) {
			const icon = document.createElement("i");
			icon.className = "wi";
			icon.textContent = level.icon;
			cityCell.append(icon, " ");
		}
		cityCell.append(city ?? "");

		row.appendChild(cityCell);

		if (!this.config.iaqi) {
			// AQI value cell
			const aqiCell = document.createElement("td");
			aqiCell.className = `aqi ${levelClass}`;
			const strong = document.createElement("strong");
			strong.textContent = aqi;
			aqiCell.appendChild(strong);
			row.appendChild(aqiCell);
		}
		table.appendChild(row);
	},

	/**
	 * Add individual air quality indicator rows
	 * @param {HTMLElement} table - Table element
	 */
	addIAQIRows(table) {
		const iaqi = this.result.data.iaqi;

		// Define air quality pollutants vs weather data
		const airQualityKeys = ["pm25", "pm10", "o3", "no2", "so2", "co"];
		const weatherKeys = ["t", "h", "p", "w"];

		// Get air quality entries with custom order
		const airQualityOrder = { pm25: 1, pm10: 2, o3: 3, no2: 4, so2: 5, co: 6 };
		const airQualityEntries = Object.entries(iaqi)
			.filter(([key]) => airQualityKeys.includes(key.toLowerCase()))
			.sort((a, b) => {
				const orderA = airQualityOrder[a[0].toLowerCase()] || 99;
				const orderB = airQualityOrder[b[0].toLowerCase()] || 99;
				return orderA - orderB;
			})
			.slice(0, this.config.maxEntries);

		// Add air quality indicators (only if iaqi is enabled)
		if (this.config.iaqi) {
			airQualityEntries.forEach(([key, data]) => {
				const row = document.createElement("tr");

				// Indicator name
				const nameCell = document.createElement("td");
				nameCell.className = "iaqi-key xsmall";
				const mainName =
					this.translate(`IAQI_${key.toUpperCase()}`) || key.toUpperCase();
				const descName = this.translate(`IAQI_${key.toUpperCase()}_DESC`) || "";
				nameCell.innerHTML = descName
					? `${mainName} <span class="iaqi-desc">(${descName})</span>`
					: mainName;
				row.appendChild(nameCell);

				// Indicator value: WAQI iaqi values are per-pollutant AQI sub-indices
				// (US EPA scale), not concentrations, so they share the AQI levels.
				const valueCell = document.createElement("td");
				valueCell.className = "iaqi-value xsmall";
				const pollutantLevel = this.getAQILevel(data.v);
				valueCell.innerHTML = `<span class="pollutant-value ${pollutantLevel?.class ?? "dimmed"}"><strong>${data.v}</strong></span>`;
				row.appendChild(valueCell);

				table.appendChild(row);
			});
		}

		// Add weather data if enabled
		if (this.config.weather) {
			const weatherEntries = Object.entries(iaqi)
				.filter(([key]) => weatherKeys.includes(key.toLowerCase()))
				.sort((a, b) => {
					// Custom sort order for weather: T, H, P, W
					const order = { t: 1, h: 2, p: 3, w: 4 };
					return (
						(order[a[0].toLowerCase()] || 99) -
						(order[b[0].toLowerCase()] || 99)
					);
				});

			weatherEntries.forEach(([key, data]) => {
				const row = document.createElement("tr");

				// Weather indicator name
				const nameCell = document.createElement("td");
				nameCell.className = `iaqi-key xsmall weather-data`;
				nameCell.innerHTML =
					this.translate(`IAQI_${key.toUpperCase()}`) || key.toUpperCase();
				row.appendChild(nameCell);

				// Weather indicator value
				const valueCell = document.createElement("td");
				valueCell.className = `iaqi-value xsmall weather-data`;
				const weatherValue = this.formatWeatherValue(key, data.v);
				valueCell.innerHTML = weatherValue.unit
					? `<strong>${weatherValue.value}</strong>${weatherValue.unit}`
					: `<strong>${weatherValue.value}</strong>`;
				row.appendChild(valueCell);

				table.appendChild(row);
			});
		}
	},

	/**
	 * Add last update timestamp row
	 * @param {HTMLElement} table - Table element
	 */
	addLastUpdateRow(table) {
		const row = document.createElement("tr");
		const cell = document.createElement("td");
		cell.colSpan = 3;
		cell.className = "last-update dimmed";
		cell.textContent = `${this.translate("LAST_UPDATE")}: ${this.result.timestamp}`;
		row.appendChild(cell);
		table.appendChild(row);
	},

	/**
	 * Process received AQI data
	 * @param {object} result - API response data
	 */
	processAQI(result) {
		this.result = {
			timestamp: this.formatTimestamp(),
			error: false,
		};

		if (result && result.status === "ok" && result.data) {
			this.result.data = result.data;

			if (this.config.debug) {
				Log.info(`${this.name} data received:`, result);
			}
		} else {
			this.result.message = result?.data || this.translate("API_ERROR");
			this.result.data = null;

			Log.warn(`${this.name} API error:`, result);
		}

		this.loaded = true;
		this.updateDom(this.config.animationSpeed);
	},

	/**
	 * Handle failed API request
	 * @param {object} error - Error information
	 */
	processError(error) {
		const errorKeys = {
			TIMEOUT: "ERROR_TIMEOUT",
			UNAUTHORIZED: "ERROR_UNAUTHORIZED",
			NOT_FOUND: "ERROR_NOT_FOUND",
			RATE_LIMIT: "ERROR_RATE_LIMIT",
		};
		let message;
		if (error?.type === "SECRET_NOT_SET") {
			message = this.translate("ERROR_SECRET_NOT_SET", { SECRET: error.message });
		} else if (error?.type === "API_ERROR") {
			message = `${this.translate("API_ERROR")}: ${error.message}`;
		} else if (errorKeys[error?.type]) {
			message = this.translate(errorKeys[error.type]);
		} else {
			message = this.translate("CONNECTION_ERROR");
			if (error?.message) {
				message += ` (${error.message})`;
			}
		}

		this.result = {
			error: true,
			message,
			timestamp: this.formatTimestamp(),
		};

		Log.error(`${this.name} failed to load AQI data:`, error);
		this.loaded = true;
		this.updateDom(this.config.animationSpeed);
	},

	/**
	 * Format weather values with appropriate units
	 * @param {string} key - Weather parameter key
	 * @param {number} value - Raw value
	 * @returns {string} Formatted value with units
	 */
	formatWeatherValue(key, value) {
		switch (key.toLowerCase()) {
			case "t": // Temperature
				if (this.config.units === "imperial") {
					return { value: Math.round((value * 9) / 5 + 32), unit: "°F" };
				}
				return { value, unit: "°C" };
			case "h": // Humidity
				return { value, unit: "%" };
			case "p": // Pressure
				if (this.config.units === "imperial") {
					return { value: Math.round(value * 0.02953), unit: " inHg" };
				}
				return { value, unit: " hPa" };
			case "w": // Wind Speed
				if (this.config.units === "imperial") {
					return { value: Math.round(value * 2.237), unit: " mph" };
				}
				return { value, unit: " m/s" };
			default:
				return { value, unit: "" };
		}
	},

	/**
	 * Build API query parameters
	 * @returns {string} Query string
	 */
	getParams() {
		const params = new URLSearchParams({
			token: this.config.token,
		});

		return `?${params.toString()}`;
	},

	/**
	 * Schedule the next update
	 * @param {number} delay - Delay in milliseconds
	 */
	scheduleUpdate(delay) {
		const nextLoad = delay !== undefined ? delay : this.config.updateInterval;

		clearTimeout(this.updateTimer);
		this.updateTimer = setTimeout(() => {
			this.updateAQI();
		}, nextLoad);
	},

	/**
	 * Handle socket notifications from node helper
	 * @param {string} notification - Notification type
	 * @param {object} payload - Notification data
	 */
	socketNotificationReceived(notification, payload) {
		if (payload.identifier !== this.identifier) {
			return;
		}

		switch (notification) {
			case "AQI_DATA":
				this.processAQI(payload.data);
				this.scheduleUpdate();
				break;

			case "AQI_ERROR":
				this.processError(payload.error);
				this.scheduleUpdate();
				break;
		}
	},

	/**
	 * Suspend module updates
	 */
	suspend() {
		this.suspended = true;
		clearTimeout(this.updateTimer);
		Log.info(`${this.name} suspended`);
	},

	/**
	 * Resume module updates
	 */
	resume() {
		this.suspended = false;
		this.updateAQI();
		Log.info(`${this.name} resumed`);
	},
});
