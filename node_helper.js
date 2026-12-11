/* MagicMirror²
 * Module: MMM-AQI
 * By Ricardo Gonzalez
 * MIT Licensed.
 */

const NodeHelper = require("node_helper");
const Log = require("logger");
const { version } = require("./package.json");

// A stray "%" (e.g. in a mistyped secret) must not throw outside the request's error handling
const safeDecode = (value) => {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
};

module.exports = NodeHelper.create({
	start() {
		Log.log("MMM-AQI helper started ...");
	},

	/**
	 * Fetch AQI data from API with improved error handling
	 * @param {string} url - API endpoint URL
	 * @param {string} identifier - Module identifier for proper routing
	 * @param {boolean} debug - Log request details
	 */
	async getAQIData(url, identifier, debug) {
		// MagicMirror² resolves `${SECRET_*}` in config.js and `**SECRET_*` in socket payloads
		// before they reach us; one left over means the environment variable is missing
		// (or MagicMirror² is older than 2.35.0, or cors is "allowAll")
		const unresolvedSecret = safeDecode(url).match(
			/\$\{(SECRET_[^}]+)\}|\*\*(SECRET_[^*]+)\*\*/,
		);
		if (unresolvedSecret) {
			const secretName = unresolvedSecret[1] ?? unresolvedSecret[2];
			Log.error(
				`MMM-AQI: ${secretName} is not set. Add it to config/config.env (requires MagicMirror² 2.35.0+ and cors other than "allowAll").`,
			);
			this.sendSocketNotification("AQI_ERROR", {
				identifier,
				error: { type: "SECRET_NOT_SET", message: secretName },
			});
			return;
		}

		try {
			if (debug) {
				Log.info(
					`MMM-AQI fetching data for ${identifier}: ${url.replace(/token=[^&]+/, "token=***")}`,
				);
			}

			const controller = new AbortController();
			const timeoutId = setTimeout(() => controller.abort(), 10000); // 10 second timeout

			const response = await fetch(url, {
				signal: controller.signal,
				headers: {
					"User-Agent": `MagicMirror-MMM-AQI/${version}`,
					Accept: "application/json",
				},
			});

			clearTimeout(timeoutId);

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}: ${response.statusText}`);
			}

			const data = await response.json();

			// Pass API errors (e.g. "Unknown station", "Invalid key") through to the user
			if (data?.status === "error") {
				Log.warn("MMM-AQI API returned error:", data.data || data.message);
				this.sendSocketNotification("AQI_ERROR", {
					identifier,
					error: {
						type: "API_ERROR",
						message: String(data.data || data.message || "API error"),
					},
				});
				return;
			}

			// Validate API response structure
			if (!this.validateAPIResponse(data)) {
				throw new Error("Invalid API response format");
			}

			Log.info(`MMM-AQI data fetched successfully for ${identifier}`);
			this.sendSocketNotification("AQI_DATA", {
				identifier,
				data,
			});
		} catch (error) {
			// undici hides the real reason (ENETUNREACH, ETIMEDOUT, CERT_*, ...) in error.cause
			const cause = error.cause?.code || error.cause?.message;
			Log.error(
				`MMM-AQI fetch error for ${identifier}:`,
				error.message,
				error.cause ?? "",
			);

			// Categorize error types for better user feedback
			let errorType = "NETWORK_ERROR";
			let errorMessage = cause ? `${error.message} (${cause})` : error.message;

			if (error.name === "AbortError") {
				errorType = "TIMEOUT";
				errorMessage = "Request timeout";
			} else if (error.message.includes("HTTP 401")) {
				errorType = "UNAUTHORIZED";
				errorMessage = "Invalid API token";
			} else if (error.message.includes("HTTP 404")) {
				errorType = "NOT_FOUND";
				errorMessage = "City not found";
			} else if (error.message.includes("HTTP 429")) {
				errorType = "RATE_LIMIT";
				errorMessage = "API rate limit exceeded";
			}

			this.sendSocketNotification("AQI_ERROR", {
				identifier,
				error: {
					type: errorType,
					message: errorMessage,
					originalError: error.message,
				},
			});
		}
	},

	/**
	 * Validate API response structure
	 * @param {object} data - API response data
	 * @returns {boolean} True if valid
	 */
	validateAPIResponse(data) {
		if (!data || typeof data !== "object") {
			return false;
		}

		// Check for required fields in successful response
		if (data.status !== "ok" || !data.data) {
			return false;
		}

		const requiredFields = ["aqi", "city"];
		return requiredFields.every((field) => data.data[field] !== undefined);
	},

	/**
	 * Handle socket notifications from frontend
	 * @param {string} notification - Notification type
	 * @param {object} payload - Notification payload
	 */
	socketNotificationReceived(notification, payload) {
		switch (notification) {
			case "GET_AQI":
				if (!payload.url || !payload.identifier) {
					Log.error("MMM-AQI: Missing required parameters");
					return;
				}
				this.getAQIData(payload.url, payload.identifier, payload.debug);
				break;

			default:
				Log.warn(`MMM-AQI: Unknown notification: ${notification}`);
		}
	},

	/**
	 * Clean up resources when stopping
	 */
	stop() {
		Log.log("MMM-AQI helper stopped");
	},
});
