/* Checks run by getGeocode and searchAddress before they call the geocoding provider: latitude and longitude must be
 * decimal degrees (within -90..90 and -180..180), an address searched 3 to 200 characters, and the number of calls per
 * minute is limited for the HTTP session and for the whole server. Symbols: lib_Geocoding.maxRequestsPerMinutePerSession (60) and lib_Geocoding.maxRequestsPerMinute (600). */
var geocodeGuard = (function () {
	var WINDOW = 60000;

	// A latitude or longitude written as a decimal number within its range, or null.
	var coordinate = function (value, limit) {
		var text = value == null ? "" : ("" + value).replace(/^\s+|\s+$/g, "");
		if (!/^[-+]?\d{1,3}(?:\.\d{1,20})?$/.test(text)) {
			return null;
		}
		var number = parseFloat(text);
		return Math.abs(number) <= limit ? number : null;
	};

	var symbol = function (name, fallback) {
		try {
			var value = parseInt("" + com.twinsoft.convertigo.engine.Engine.theApp.databaseObjectsManager
				.getCompiledValue("$" + "{" + name + "=" + fallback + "}"), 10);
			return isNaN(value) || value < 1 ? fallback : value;
		} catch (e) {
			return fallback;
		}
	};

	// Counts a call in the one minute window of its key ("start:count" in a concurrent map); returns the count.
	var count = function (map, key, now) {
		var updated = map.compute(key, function (ignored, previous) {
			var parts = previous == null ? null : ("" + previous).split(":");
			if (parts == null || now - parseInt(parts[0], 10) >= WINDOW) {
				return now + ":1";
			}
			return parts[0] + ":" + (parseInt(parts[1], 10) + 1);
		});
		return parseInt(("" + updated).split(":")[1], 10);
	};

	var sharedMap = function (holder) {
		var map = holder.getAttribute("lib_Geocoding.calls");
		if (map == null) {
			map = new java.util.concurrent.ConcurrentHashMap();
			holder.setAttribute("lib_Geocoding.calls", map);
		}
		return map;
	};

	// The text of an address searched (searchAddress): 3 to 200 characters once trimmed, or null.
	var query = function (value) {
		var text = value == null ? "" : ("" + value).replace(/\s+/g, " ").replace(/^\s+|\s+$/g, "");
		return text.length >= 3 && text.length <= 200 ? text : null;
	};

	// The number of addresses asked (searchAddress): 1 to 10, 5 by default.
	var limit = function (value) {
		var number = parseInt(value == null ? "" : "" + value, 10);
		return isNaN(number) ? 5 : Math.min(10, Math.max(1, number));
	};

	var check = function (latitude, longitude, context) {
		if (coordinate(latitude, 90) == null || coordinate(longitude, 180) == null) {
			throw new java.lang.IllegalArgumentException("Invalid coordinates");
		}
		counted(context);
	};

	// The calls of a search of an address are counted with the others (one limit per minute for the session and the server)
	var checkQuery = function (q, context) {
		if (query(q) == null) {
			throw new java.lang.IllegalArgumentException("An address of 3 to 200 characters is searched");
		}
		counted(context);
	};

	var counted = function (context) {
		var now = java.lang.System.currentTimeMillis();
		var server = null;
		try {
			server = context.httpServletRequest.getServletContext();
		} catch (e) {
			server = null;
		}
		if (server != null && count(sharedMap(server), "server", now) > symbol("lib_Geocoding.maxRequestsPerMinute", 600)) {
			throw new java.lang.SecurityException("Too many geocoding requests, try again later");
		}
		var session = context.httpSession;
		if (session != null && count(sharedMap(session), "session", now) > symbol("lib_Geocoding.maxRequestsPerMinutePerSession", 60)) {
			throw new java.lang.SecurityException("Too many geocoding requests, try again later");
		}
	};

	return { coordinate: coordinate, query: query, limit: limit, count: count, check: check, checkQuery: checkQuery };
})();
