const multer = require('multer');
const path = require('path');
const config = require('../config/config');
const { randomUUID } = require('crypto');

// Storage configuration
const storage = process.env.VERCEL
    ? multer.memoryStorage()
    : multer.diskStorage({
        destination: (req, file, cb) => {
            cb(null, config.UPLOAD_PATH);
        },
        filename: (req, file, cb) => {
            const uniqueName = randomUUID() + path.extname(file.originalname).toLowerCase();
            cb(null, uniqueName);
        }
    });

// Accept only matching image extensions and MIME types.
const fileFilter = (req, file, cb) => {
    const allowedTypes = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.gif': 'image/gif',
        '.webp': 'image/webp'
    };
    const extension = path.extname(file.originalname || '').toLowerCase();

    if (allowedTypes[extension] === String(file.mimetype || '').toLowerCase()) {
        cb(null, true);
    } else {
        cb(new Error('Only image files are allowed!'), false);
    }
};

// Upload configuration
exports.upload = multer({
    storage: storage,
    limits: {
        fileSize: config.MAX_FILE_SIZE
    },
    fileFilter: fileFilter
});

// Error handling middleware for multer
exports.uploadError = (err, req, res, next) => {
    if (err instanceof multer.MulterError) {
        if (err.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({
                success: false,
                message: 'File size too large. Maximum size is 5MB.'
            });
        }
        return res.status(400).json({
            success: false,
            message: err.message
        });
    } else if (err) {
        return res.status(400).json({
            success: false,
            message: err.message
        });
    }
    next();
};
