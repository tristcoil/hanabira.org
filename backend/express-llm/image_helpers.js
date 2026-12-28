/**
 * Image Processing Helpers
 * Contains functions for processing and managing images
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const sharp = require('sharp');
const { colors } = require('./utils');

// Image processing configuration
let imageDir;

// Cleanup interval reference for graceful shutdown
let _cleanupInterval = null;

// Initialize module
function initialize(dirs) {
  imageDir = dirs.imageDir;
  
  // Start periodic image cleanup (every 30 minutes, delete images older than 1 hour)
  startImageCleanup();
  
  return {
    processImage,
    getImagePath,
    shutdown
  };
}

/**
 * Process an uploaded image
 * @param {Buffer} imageBuffer - Buffer containing the image data
 * @param {String} userId - User ID for tracking purposes
 * @returns {Promise<Object>} - Object containing the processed image info
 */
async function processImage(imageBuffer, userId) {
  try {
    // Generate a content-based hash for deduplication (only hash the image content)
    const contentHash = crypto
      .createHash('sha256')
      .update(imageBuffer)
      .digest('hex');
    
    const filename = `${contentHash}.webp`;
    const outputPath = path.join(imageDir, filename);
    
    // If file already exists (same image content), return cached result
    if (fs.existsSync(outputPath)) {
      console.log(colors.blue, `Using existing processed image (deduplicated) for user ${userId || 'anonymous'}`);
      const stats = await sharp(outputPath).metadata();
      return {
        filename,
        path: outputPath,
        hash: contentHash,
        width: stats.width,
        height: stats.height,
        format: stats.format,
        size: fs.statSync(outputPath).size
      };
    }
    
    console.log(colors.blue, `Processing new image for user ${userId || 'anonymous'}`);
    
    // Process the image with sharp
    await sharp(imageBuffer)
      .resize({
        width: 1200,
        height: 1600,
        fit: 'inside',
        withoutEnlargement: true
      })
      .sharpen()
      .normalize()
      .webp({ quality: 85 })
      .toFile(outputPath);
    
    const stats = await sharp(outputPath).metadata();
    
    return {
      filename,
      path: outputPath,
      hash: contentHash,
      width: stats.width,
      height: stats.height,
      format: stats.format,
      size: fs.statSync(outputPath).size
    };
  } catch (error) {
    console.error('Error processing image:', error);
    throw new Error(`Image processing failed: ${error.message}`);
  }
}

/**
 * Get the path for an image by its filename
 */
function getImagePath(filename) {
  return path.join(imageDir, filename);
}

/**
 * Delete processed images older than maxAgeMs (default: 1 hour)
 */
function cleanupOldImages(maxAgeMs = 60 * 60 * 1000) {
  if (!imageDir || !fs.existsSync(imageDir)) return;
  
  try {
    const now = Date.now();
    const files = fs.readdirSync(imageDir);
    let deleted = 0;
    
    for (const file of files) {
      const filePath = path.join(imageDir, file);
      try {
        const stat = fs.statSync(filePath);
        if (stat.isFile() && (now - stat.mtimeMs) > maxAgeMs) {
          fs.unlinkSync(filePath);
          deleted++;
        }
      } catch (e) {
        // Skip files that can't be stat'd or deleted
      }
    }
    
    if (deleted > 0) {
      console.log(colors.green, `Image cleanup: deleted ${deleted} old image(s) from ${imageDir}`);
    }
  } catch (error) {
    console.error('Error during image cleanup:', error);
  }
}

/**
 * Start periodic cleanup of old images (every 30 minutes)
 */
function startImageCleanup() {
  // Run an initial cleanup shortly after startup
  setTimeout(() => cleanupOldImages(), 60 * 1000);
  
  // Schedule recurring cleanup every 30 minutes
  _cleanupInterval = setInterval(() => cleanupOldImages(), 30 * 60 * 1000);
}

/**
 * Cleanup on shutdown
 */
function shutdown() {
  if (_cleanupInterval) {
    clearInterval(_cleanupInterval);
    _cleanupInterval = null;
  }
}

module.exports = { initialize };
