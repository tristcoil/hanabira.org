/**
 * Usage Logger Module
 * Tracks API usage per user with efficient JSON file storage
 */

const fs = require('fs');
const path = require('path');
const { colors } = require('./utils');

class UsageLogger {
  constructor(dataDir) {
    this.dataDir = dataDir || path.join(__dirname, 'usage_logs');
    this.currentLogFile = path.join(this.dataDir, 'current_usage.json');
    this.archiveDir = path.join(this.dataDir, 'archive');
    
    // Ensure directories exist
    this.initializeDirectories();
    
    // In-memory cache for current day's data
    this.cache = this.loadCurrentLog();
    
    // Auto-save interval (every 5 minutes)
    this.saveInterval = setInterval(() => this.saveToFile(), 5 * 60 * 1000);
    
    // Daily rotation check (every hour)
    this.rotationInterval = setInterval(() => this.checkRotation(), 60 * 60 * 1000);
    
    console.log(colors.green(`✓ Usage Logger initialized: ${this.dataDir}`));
  }

  initializeDirectories() {
    try {
      if (!fs.existsSync(this.dataDir)) {
        fs.mkdirSync(this.dataDir, { recursive: true });
        console.log(colors.cyan(`Created usage logs directory: ${this.dataDir}`));
      }
      if (!fs.existsSync(this.archiveDir)) {
        fs.mkdirSync(this.archiveDir, { recursive: true });
        console.log(colors.cyan(`Created archive directory: ${this.archiveDir}`));
      }
    } catch (error) {
      console.error(colors.red('Error initializing usage logger directories:'), error);
    }
  }

  loadCurrentLog() {
    try {
      if (fs.existsSync(this.currentLogFile)) {
        const data = fs.readFileSync(this.currentLogFile, 'utf8');
        const parsed = JSON.parse(data);
        console.log(colors.cyan(`Loaded existing usage log with ${Object.keys(parsed.users || {}).length} users`));
        return parsed;
      }
    } catch (error) {
      console.error(colors.yellow('Error loading current log, starting fresh:'), error.message);
    }
    
    return {
      startDate: this.getToday(),
      lastUpdated: new Date().toISOString(),
      users: {}
    };
  }

  getToday() {
    return new Date().toISOString().split('T')[0]; // YYYY-MM-DD
  }

  /**
   * Log an API call
   * @param {string} userId - User email or ID
   * @param {string} endpoint - API endpoint path (e.g., "/v1/translate")
   * @param {string} endpointType - "standard" or "heavy"
   * @param {boolean} cached - Whether response was cached
   * @param {number} responseTime - Response time in ms (optional)
   * @param {string} userSub - user id (sub) (optional)
   */
  logApiCall(userId, endpoint, endpointType = 'standard', cached = false, responseTime = null, userSub = null) {
    try {
      if (!userId) {
        console.warn(colors.yellow('Cannot log API call: userId is required'));
        return;
      }

      const today = this.getToday();
      
      // Initialize user data if not exists
      if (!this.cache.users[userId]) {
        this.cache.users[userId] = {
          totalCalls: 0,
          firstSeen: new Date().toISOString(),
          daily: {}
        };
      }

      const userData = this.cache.users[userId];
      if (userSub && userData.sub !== userSub) {
        userData.sub = userSub;
      }

      // Initialize today's data if not exists
      if (!userData.daily[today]) {
        userData.daily[today] = {
          totalCalls: 0,
          standardCalls: 0,
          heavyCalls: 0,
          mangaOcrCalls: 0,
          subtitleTranslationCalls: 0,
          segmentationCalls: 0,
          cachedCalls: 0,
          endpoints: {},
          calls: []
        };
      }

      const dailyData = userData.daily[today];

      // Create call record (minimal data for storage efficiency)
      const callRecord = {
        t: new Date().toISOString(), // timestamp
        e: endpoint, // endpoint
        c: cached || false, // cached
        type: endpointType // type (standard/heavy)
      };

      // Only add responseTime if provided (optional field)
      if (responseTime !== undefined) {
        callRecord.r = responseTime; // responseTime
      }

      // Update counters
      // Always track total event count and cached breakdown for analytics
      dailyData.totalCalls++;
      userData.totalCalls++;
      if (cached) {
        // Cached requests are recorded separately and DO NOT consume quota
        dailyData.cachedCalls++;
      } else {
        // Only non-cached calls count toward standard/heavy/mangaOcr usage
        if (endpointType === 'heavy') {
          dailyData.heavyCalls++;
        } else if (endpointType === 'mangaOcr') {
          dailyData.mangaOcrCalls = (dailyData.mangaOcrCalls || 0) + 1;
        } else if (endpointType === 'subtitleTranslation') {
          dailyData.subtitleTranslationCalls = (dailyData.subtitleTranslationCalls || 0) + 1;
        } else if (endpointType === 'segmentation') {
          dailyData.segmentationCalls = (dailyData.segmentationCalls || 0) + 1;
        } else if (endpointType === 'deepl') {
          dailyData.deeplCalls = (dailyData.deeplCalls || 0) + 1;
        } else {
          dailyData.standardCalls++;
        }
      }

      // Track endpoint-specific counts
      if (!dailyData.endpoints[endpoint]) {
        dailyData.endpoints[endpoint] = 0;
      }
      dailyData.endpoints[endpoint]++;

      // Add to calls array (limit to last 50 per day to prevent file bloat)
      // We reduced from 100 to 50 for better storage efficiency
      dailyData.calls.push(callRecord);
      if (dailyData.calls.length > 50) {
        dailyData.calls.shift(); // Remove oldest
      }

      // Update timestamp
      this.cache.lastUpdated = new Date().toISOString();

      // Log to console
      console.log(colors.magenta(
        `[USAGE] ${userId} - ${endpoint} (${endpointType}) - Daily: ${dailyData.totalCalls}`
      ));

    } catch (error) {
      console.error(colors.red('Error logging API call:'), error);
    }
  }

  /**
   * Get usage data for a specific user
   * @param {string} userId - User email or ID
   * @param {number} days - Number of days to retrieve (default: 30)
   */
  getUserUsage(userId, days = 30) {
    try {
      const userData = this.cache.users[userId];
      if (!userData) {
        return {
          totalCalls: 0,
          daily: {},
          endpoints: {}
        };
      }

      // Get dates for the requested period
      const dates = this.getDateRange(days);
      const filteredDaily = {};
      const endpointTotals = {};

      dates.forEach(date => {
        if (userData.daily[date]) {
          filteredDaily[date] = userData.daily[date];
          
          // Aggregate endpoint totals
          Object.entries(userData.daily[date].endpoints).forEach(([endpoint, count]) => {
            endpointTotals[endpoint] = (endpointTotals[endpoint] || 0) + count;
          });
        }
      });

      return {
        totalCalls: userData.totalCalls,
        daily: filteredDaily,
        endpoints: endpointTotals,
        firstSeen: userData.firstSeen
      };
    } catch (error) {
      console.error(colors.red('Error getting user usage:'), error);
      return { totalCalls: 0, daily: {}, endpoints: {} };
    }
  }

  /**
   * Get today's usage for a user
   */
  getTodayUsage(userId) {
    try {
      const today = this.getToday();
      const userData = this.cache.users[userId];
      
      if (!userData || !userData.daily[today]) {
        return {
          totalCalls: 0,
          standardCalls: 0,
          heavyCalls: 0,
          deeplCalls: 0,
          mangaOcrCalls: 0,
          subtitleTranslationCalls: 0,
          segmentationCalls: 0,
          cachedCalls: 0,
          endpoints: {}
        };
      }

      return userData.daily[today];
    } catch (error) {
      console.error(colors.red('Error getting today usage:'), error);
      return { totalCalls: 0, standardCalls: 0, heavyCalls: 0, deeplCalls: 0, mangaOcrCalls: 0, subtitleTranslationCalls: 0, segmentationCalls: 0, cachedCalls: 0, endpoints: {} };
    }
  }

  /**
   * Generate array of dates for the last N days
   */
  getDateRange(days) {
    const dates = [];
    const today = new Date();
    
    for (let i = 0; i < days; i++) {
      const date = new Date(today);
      date.setDate(date.getDate() - i);
      dates.push(date.toISOString().split('T')[0]);
    }
    
    return dates.reverse(); // Oldest first
  }

  /**
   * Save in-memory cache to file
   */
  saveToFile() {
    try {
      const json = JSON.stringify(this.cache, null, 2);
      fs.writeFileSync(this.currentLogFile, json, 'utf8');
      console.log(colors.green(`✓ Usage log saved (${Object.keys(this.cache.users).length} users)`));
    } catch (error) {
      console.error(colors.red('Error saving usage log:'), error);
    }
  }

  /**
   * Check if log rotation is needed (daily rotation)
   */
  checkRotation() {
    try {
      const today = this.getToday();
      
      if (this.cache.startDate !== today) {
        console.log(colors.yellow(`Rotating usage log: ${this.cache.startDate} -> ${today}`));
        this.rotateLog();
      }
    } catch (error) {
      console.error(colors.red('Error checking log rotation:'), error);
    }
  }

  /**
   * Rotate log file (archive old data, clean up old entries)
   */
  rotateLog() {
    try {
      // Save current log before rotation
      this.saveToFile();
      
      // Archive old log with date
      const archiveFile = path.join(this.archiveDir, `usage_${this.cache.startDate}.json`);
      fs.copyFileSync(this.currentLogFile, archiveFile);
      console.log(colors.cyan(`Archived log to: ${archiveFile}`));
      
      // Clean up old daily data (keep last 90 days per user)
      const cutoffDate = new Date();
      cutoffDate.setDate(cutoffDate.getDate() - 90);
      const cutoffStr = cutoffDate.toISOString().split('T')[0];
      
      Object.keys(this.cache.users).forEach(userId => {
        const userData = this.cache.users[userId];
        const dailyDates = Object.keys(userData.daily);
        
        dailyDates.forEach(date => {
          if (date < cutoffStr) {
            delete userData.daily[date];
          }
        });
      });
      
      // Update start date
      this.cache.startDate = this.getToday();
      this.cache.lastUpdated = new Date().toISOString();
      
      // Save cleaned log
      this.saveToFile();
      
    } catch (error) {
      console.error(colors.red('Error rotating log:'), error);
    }
  }

  /**
   * Get all archived log files
   */
  getArchiveFiles() {
    try {
      const files = fs.readdirSync(this.archiveDir)
        .filter(file => file.startsWith('usage_') && file.endsWith('.json'))
        .sort()
        .reverse(); // Newest first
      
      return files.map(file => ({
        filename: file,
        path: path.join(this.archiveDir, file),
        date: file.replace('usage_', '').replace('.json', '')
      }));
    } catch (error) {
      console.error(colors.red('Error getting archive files:'), error);
      return [];
    }
  }

  /**
   * Erase one user's usage history from the live log and every archive
   * (account deletion / GDPR). Only the entry keyed by this exact userId is
   * touched, so other users' counts are untouched.
   * @returns {number} how many files the user was removed from
   */
  purgeUser(userId) {
    if (!userId || typeof userId !== 'string') return 0;
    let removed = 0;

    if (this.cache.users && this.cache.users[userId]) {
      delete this.cache.users[userId];
      this.saveToFile();
      removed++;
    }

    for (const archive of this.getArchiveFiles()) {
      try {
        const data = JSON.parse(fs.readFileSync(archive.path, 'utf8'));
        if (data.users && data.users[userId]) {
          delete data.users[userId];
          fs.writeFileSync(archive.path, JSON.stringify(data, null, 2), 'utf8');
          removed++;
        }
      } catch (error) {
        console.error(colors.red(`Error purging user from ${archive.filename}:`), error.message);
      }
    }

    console.log(colors.yellow(`Usage log purge: user removed from ${removed} file(s)`));
    return removed;
  }

  /**
   * Cleanup on shutdown
   */
  shutdown() {
    if (this.saveInterval) {
      clearInterval(this.saveInterval);
    }
    if (this.rotationInterval) {
      clearInterval(this.rotationInterval);
    }
    this.saveToFile();
    console.log(colors.yellow('Usage logger shutdown complete'));
  }
}

module.exports = UsageLogger;
