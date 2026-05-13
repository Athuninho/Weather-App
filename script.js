
// --- Configuration ---
const CONFIG = {
    API_KEY: 'd5ca7ba529907231f816115a08c3459b',
    BASE_URL: 'https://api.openweathermap.org/data/2.5',
    GEO_URL: 'https://api.openweathermap.org/geo/1.0',
    DEFAULT_CITY: 'Mombasa'
};

// --- State Management ---
const AppState = {
    city: '',
    unit: localStorage.getItem('nowcast-unit') || 'metric', // 'metric' (C) or 'imperial' (F)
    theme: localStorage.getItem('nowcast-theme') || 'dark',
    history: JSON.parse(localStorage.getItem('nowcast-history')) || [],
    currentData: null,
    forecastData: null
};

// --- Weather Service ---
class WeatherService {
    static async fetchData(endpoint, params = {}) {
        const queryParams = new URLSearchParams({
            ...params,
            appid: CONFIG.API_KEY,
            units: AppState.unit
        });

        try {
            const response = await fetch(`${CONFIG.BASE_URL}/${endpoint}?${queryParams}`);
            if (!response.ok) throw new Error('City not found');
            return await response.json();
        } catch (error) {
            console.error('API Fetch Error:', error);
            throw error;
        }
    }

    static async getAirPollution(lat, lon) {
        return this.fetchData('air_pollution', { lat, lon });
    }

    static async getWeatherDataByCity(city) {
        const current = await this.fetchData('weather', { q: city });
        const { lat, lon } = current.coord;
        const forecast = await this.fetchData('forecast', { q: city });
        const aqi = await this.getAirPollution(lat, lon);
        const uv = await this.getUVIndex(lat, lon);
        return { current, forecast, aqi, uv };
    }

    static async getWeatherDataByCoords(lat, lon) {
        const current = await this.fetchData('weather', { lat, lon });
        const forecast = await this.fetchData('forecast', { lat, lon });
        const aqi = await this.getAirPollution(lat, lon);
        const uv = await this.getUVIndex(lat, lon);
        return { current, forecast, aqi, uv };
    }

    static async getUVIndex(lat, lon) {
        // Using current weather coords for UV (legacy endpoint is simpler for 2.5)
        // Alternatively, uvi is sometimes part of onecall
        try {
            const response = await fetch(`${CONFIG.BASE_URL}/uvi?lat=${lat}&lon=${lon}&appid=${CONFIG.API_KEY}`);
            return await response.json();
        } catch (e) {
            return { value: 0 };
        }
    }
}

// --- UI Handler ---
class UIHandler {
    static dom = {
        cityInput: document.getElementById('city-input'),
        locationBtn: document.getElementById('location-btn'),
        unitToggle: document.getElementById('unit-toggle'),
        themeToggle: document.getElementById('theme-toggle'),
        currentWeather: document.getElementById('current-weather'),
        hourlyContainer: document.getElementById('hourly-container'),
        dailyContainer: document.getElementById('daily-container'),
        sunrise: document.getElementById('sunrise-time'),
        sunset: document.getElementById('sunset-time'),
        aqiValue: document.getElementById('aqi-value'),
        aqiStatus: document.getElementById('aqi-status'),
        humidity: document.querySelector('#humidity-card .value'),
        wind: document.querySelector('#wind-card .value'),
        pressure: document.querySelector('#pressure-card .value'),
        visibility: document.querySelector('#visibility-card .value'),
        bgOverlay: document.getElementById('bg-overlay'),
        errorModal: document.getElementById('error-modal'),
        closeModal: document.getElementById('close-modal'),
        unitLabel: document.getElementById('unit-label'),
        searchHistory: document.getElementById('search-history'),
        voiceBtn: document.getElementById('voice-btn'),
        uvValue: document.getElementById('uv-value'),
        uvBadge: document.getElementById('uv-badge')
    };

    static init() {
        // Theme init
        document.body.className = `theme-${AppState.theme}`;
        this.dom.themeToggle.innerHTML = AppState.theme === 'dark' ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
        this.dom.unitLabel.textContent = AppState.unit === 'metric' ? '°C' : '°F';

        // Listeners
        this.dom.cityInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                App.handleSearch(e.target.value);
                this.dom.searchHistory.classList.add('hidden');
            }
        });

        this.dom.cityInput.addEventListener('focus', () => this.renderHistory());
        
        document.addEventListener('click', (e) => {
            if (!this.dom.cityInput.contains(e.target) && !this.dom.searchHistory.contains(e.target)) {
                this.dom.searchHistory.classList.add('hidden');
            }
        });

        this.dom.locationBtn.addEventListener('click', App.handleLocation);
        this.dom.voiceBtn.addEventListener('click', App.handleVoiceSearch);
        this.dom.themeToggle.addEventListener('click', App.toggleTheme);
        this.dom.unitToggle.addEventListener('click', App.toggleUnits);
        this.dom.closeModal.addEventListener('click', () => this.dom.errorModal.classList.add('hidden'));
    }

    static updateWeather(data) {
        const { current, forecast, aqi, uv } = data;

        // Update Current Weather
        this.dom.currentWeather.innerHTML = `
            <div class="weather-icon">${this.getWeatherIcon(current.weather[0].icon)}</div>
            <h1 class="temp-main">${Math.round(current.main.temp)}°</h1>
            <p class="weather-desc">${current.weather[0].description}</p>
            <div class="location-info">
                <i class="fas fa-location-dot"></i> ${current.name}, ${current.sys.country}
            </div>
            <p class="date">${new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</p>
        `;

        // Update Details
        this.dom.humidity.textContent = `${current.main.humidity}%`;
        this.dom.wind.textContent = `${current.wind.speed} ${AppState.unit === 'metric' ? 'm/s' : 'mph'}`;
        this.dom.pressure.textContent = `${current.main.pressure} hPa`;
        this.dom.visibility.textContent = `${(current.visibility / 1000).toFixed(1)} km`;

        // Update Sun & AQI
        this.dom.sunrise.textContent = this.formatTime(current.sys.sunrise, current.timezone);
        this.dom.sunset.textContent = this.formatTime(current.sys.sunset, current.timezone);

        const aqiLevel = aqi.list[0].main.aqi;
        const aqiMap = { 1: 'Good', 2: 'Fair', 3: 'Moderate', 4: 'Poor', 5: 'Very Poor' };
        this.dom.aqiValue.textContent = aqiLevel;
        this.dom.aqiStatus.textContent = aqiMap[aqiLevel];
        this.dom.aqiStatus.style.background = this.getAQIColor(aqiLevel);

        // Update UV
        const uvValue = uv.value || 0;
        this.dom.uvValue.textContent = uvValue.toFixed(1);
        this.dom.uvBadge.textContent = this.getUVStatus(uvValue);
        this.dom.uvBadge.style.background = this.getUVColor(uvValue);

        // Update Hourly
        this.renderHourly(forecast.list.slice(0, 8));

        // Update Daily
        this.renderDaily(forecast.list);

        // Update Background
        this.updateBackground(current.weather[0].main.toLowerCase());
    }

    static renderHourly(list) {
        this.dom.hourlyContainer.innerHTML = list.map(item => `
            <div class="hourly-item">
                <span class="time">${new Date(item.dt * 1000).getHours()}:00</span>
                ${this.getWeatherIcon(item.weather[0].icon)}
                <span class="temp">${Math.round(item.main.temp)}°</span>
            </div>
        `).join('');
    }

    static renderDaily(list) {
        // Group by day (getting one sample per day)
        const dailyData = list.filter((_, index) => index % 8 === 0).slice(0, 5);
        this.dom.dailyContainer.innerHTML = dailyData.map(item => `
            <div class="daily-item">
                <span class="day">${new Date(item.dt * 1000).toLocaleDateString('en-US', { weekday: 'short' })}</span>
                <span class="condition">${item.weather[0].main}</span>
                ${this.getWeatherIcon(item.weather[0].icon)}
                <span class="max">${Math.round(item.main.temp_max)}°</span>
                <span class="min">${Math.round(item.main.temp_min)}°</span>
            </div>
        `).join('');
    }

    static getWeatherIcon(code) {
        const iconMap = {
            '01d': '<i class="fas fa-sun" style="color: #fbbf24"></i>',
            '01n': '<i class="fas fa-moon" style="color: #f8fafc"></i>',
            '02d': '<i class="fas fa-cloud-sun" style="color: #fbbf24"></i>',
            '02n': '<i class="fas fa-cloud-moon" style="color: #94a3b8"></i>',
            '03d': '<i class="fas fa-cloud" style="color: #94a3b8"></i>',
            '03n': '<i class="fas fa-cloud" style="color: #94a3b8"></i>',
            '04d': '<i class="fas fa-clouds" style="color: #64748b"></i>',
            '09d': '<i class="fas fa-cloud-showers-heavy" style="color: #38bdf8"></i>',
            '10d': '<i class="fas fa-cloud-sun-rain" style="color: #38bdf8"></i>',
            '11d': '<i class="fas fa-cloud-bolt" style="color: #fde047"></i>',
            '13d': '<i class="fas fa-snowflake" style="color: #f8fafc"></i>',
            '50d': '<i class="fas fa-smog" style="color: #94a3b8"></i>'
        };
        return iconMap[code] || iconMap['01d'];
    }

    static updateBackground(condition) {
        const overlays = {
            clear: 'var(--grad-sunny)',
            clouds: 'var(--grad-cloudy)',
            rain: 'var(--grad-rainy)',
            drizzle: 'var(--grad-rainy)',
            thunderstorm: 'var(--grad-rainy)',
            snow: 'var(--grad-cloudy)',
            mist: 'var(--grad-cloudy)',
            default: 'var(--grad-night)'
        };
        this.dom.bgOverlay.style.background = overlays[condition] || overlays.default;
        this.renderWeatherEffects(condition);
    }

    static renderWeatherEffects(condition) {
        const container = document.getElementById('weather-animation');
        container.innerHTML = ''; // Clear previous

        if (condition.includes('rain') || condition.includes('drizzle')) {
            for (let i = 0; i < 30; i++) {
                const drop = document.createElement('div');
                drop.className = 'rain-drop';
                drop.style.left = `${Math.random() * 100}%`;
                drop.style.animationDelay = `${Math.random() * 1}s`;
                drop.style.opacity = Math.random();
                container.appendChild(drop);
            }
        } else if (condition.includes('clear')) {
            const sun = document.createElement('div');
            sun.className = 'sun-glow-effect';
            container.appendChild(sun);
        } else if (condition.includes('clouds')) {
            for (let i = 0; i < 5; i++) {
                const cloud = document.createElement('div');
                cloud.className = 'cloud-particle';
                cloud.style.width = `${200 + Math.random() * 300}px`;
                cloud.style.height = `${100 + Math.random() * 100}px`;
                cloud.style.top = `${Math.random() * 40}%`;
                cloud.style.left = `-${Math.random() * 100}px`;
                cloud.style.animationDelay = `${Math.random() * 10}s`;
                cloud.style.animationDuration = `${15 + Math.random() * 15}s`;
                container.appendChild(cloud);
            }
        }
    }

    static formatTime(timestamp, timezone) {
        return new Date((timestamp + timezone) * 1000).toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
            timeZone: 'UTC'
        });
    }

    static getAQIColor(level) {
        const colors = ['#10b981', '#fbbf24', '#f59e0b', '#ef4444', '#7f1d1d'];
        return colors[level - 1] || colors[0];
    }

    static getUVStatus(value) {
        if (value <= 2) return 'Low';
        if (value <= 5) return 'Moderate';
        if (value <= 7) return 'High';
        if (value <= 10) return 'Very High';
        return 'Extreme';
    }

    static getUVColor(value) {
        if (value <= 2) return '#10b981';
        if (value <= 5) return '#fbbf24';
        if (value <= 7) return '#f59e0b';
        if (value <= 10) return '#ef4444';
        return '#7c3aed';
    }

    static renderHistory() {
        if (AppState.history.length === 0) {
            this.dom.searchHistory.classList.add('hidden');
            return;
        }

        this.dom.searchHistory.innerHTML = AppState.history.map(city => `
            <div class="history-item" data-city="${city}">
                <i class="fas fa-history"></i>
                <span>${city}</span>
            </div>
        `).join('');

        this.dom.searchHistory.classList.remove('hidden');

        // Add item listeners
        this.dom.searchHistory.querySelectorAll('.history-item').forEach(item => {
            item.addEventListener('click', () => {
                App.handleSearch(item.dataset.city);
                this.dom.searchHistory.classList.add('hidden');
                this.dom.cityInput.value = item.dataset.city;
            });
        });
    }

    static showError(msg) {
        document.getElementById('error-message').textContent = msg;
        this.dom.errorModal.classList.remove('hidden');
    }

    static toggleLoading(show) {
        this.dom.currentWeather.classList.toggle('loading', show);
    }
}

// --- App Controller ---
class App {
    static async init() {
        UIHandler.init();

        // Try to get current location or use default
        try {
            await this.handleLocation();
        } catch {
            this.handleSearch(CONFIG.DEFAULT_CITY);
        }
    }

    static async handleSearch(city) {
        if (!city) return;
        UIHandler.toggleLoading(true);
        try {
            const data = await WeatherService.getWeatherDataByCity(city);
            UIHandler.updateWeather(data);
            this.saveToHistory(city);
        } catch (err) {
            UIHandler.showError('City not found. Please check the name and try again.');
        } finally {
            UIHandler.toggleLoading(false);
        }
    }

    static handleLocation = () => {
        return new Promise((resolve, reject) => {
            if (!navigator.geolocation) {
                UIHandler.showError('Geolocation is not supported by your browser');
                reject();
                return;
            }

            if (!window.isSecureContext) {
                UIHandler.showError('Geolocation requires a secure connection (HTTPS or localhost). Please run this on a server.');
                reject();
                return;
            }

            navigator.geolocation.getCurrentPosition(async (pos) => {
                UIHandler.toggleLoading(true);
                try {
                    const data = await WeatherService.getWeatherDataByCoords(pos.coords.latitude, pos.coords.longitude);
                    UIHandler.updateWeather(data);
                    resolve();
                } catch (err) {
                    UIHandler.showError('Could not fetch weather for your location.');
                    reject();
                } finally {
                    UIHandler.toggleLoading(false);
                }
            }, () => {
                UIHandler.showError('Location access denied. Using default city.');
                reject();
            });
        });
    }

    static handleVoiceSearch = () => {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SpeechRecognition) {
            UIHandler.showError('Voice search is not supported in your browser.');
            return;
        }

        const recognition = new SpeechRecognition();
        recognition.lang = 'en-US';
        
        recognition.onstart = () => {
            UIHandler.dom.voiceBtn.classList.add('recording');
        };

        recognition.onresult = (event) => {
            const transcript = event.results[0][0].transcript;
            UIHandler.dom.cityInput.value = transcript;
            App.handleSearch(transcript);
        };

        recognition.onerror = () => {
            UIHandler.dom.voiceBtn.classList.remove('recording');
        };

        recognition.onend = () => {
            UIHandler.dom.voiceBtn.classList.remove('recording');
        };

        recognition.start();
    }

    static toggleTheme = () => {
        AppState.theme = AppState.theme === 'dark' ? 'light' : 'dark';
        localStorage.setItem('nowcast-theme', AppState.theme);
        UIHandler.init(); // Refresh icons/labels
    }

    static toggleUnits = () => {
        AppState.unit = AppState.unit === 'metric' ? 'imperial' : 'metric';
        localStorage.setItem('nowcast-unit', AppState.unit);
        UIHandler.dom.unitLabel.textContent = AppState.unit === 'metric' ? '°C' : '°F';
        // Refresh data with new units
        const currentCity = document.querySelector('.location-info')?.textContent.trim().split(',')[0];
        if (currentCity) this.handleSearch(currentCity);
    }

    static saveToHistory(city) {
        if (AppState.history.includes(city)) return;
        AppState.history = [city, ...AppState.history.slice(0, 4)];
        localStorage.setItem('nowcast-history', JSON.stringify(AppState.history));
    }
}

// Bootstrap App
document.addEventListener('DOMContentLoaded', () => App.init());
