/**
 * Directory Helpers
 * Contains functions for managing directories and files
 */

const fs = require('fs');
const path = require('path');
const { colors } = require('./utils');

/**
 * Ensure a directory exists, creating it if necessary
 * @param {String} dirPath - Path to the directory
 * @returns {String} - Path to the directory
 */
function ensureDirectoryExists(dirPath) {
  try {
    if (!fs.existsSync(dirPath)) {
      fs.mkdirSync(dirPath, { recursive: true });
      console.log(colors.green, `Created directory: ${dirPath}`);
    }
    return dirPath;
  } catch (error) {
    console.error(`Error creating directory ${dirPath}:`, error);
    return dirPath; // Return path anyway to avoid undefined errors
  }
}

/**
 * Initialize directory structure for the application
 * @param {Object} config - Application configuration
 * @returns {Object} - Object containing paths to various directories
 */
function initializeDirectories(config) {
  // Get base directory from config or use default
  const baseDir = config.DATA_DIRECTORY || path.join(__dirname, 'data');
  
  // Create main data directory
  ensureDirectoryExists(baseDir);
  
  // Create subdirectories
  const dirs = {
    vocabDir: ensureDirectoryExists(path.join(baseDir, 'vocab_json')),
    vocabDirO1: ensureDirectoryExists(path.join(baseDir, 'vocab_json_o1')),
    translationDir: ensureDirectoryExists(path.join(baseDir, 'translations')),
    imageDir: ensureDirectoryExists(path.join(baseDir, 'images')),
    logsDir: ensureDirectoryExists(path.join(__dirname, 'logs'))
  };
  
  return dirs;
}

module.exports = {
  ensureDirectoryExists,
  initializeDirectories
};
