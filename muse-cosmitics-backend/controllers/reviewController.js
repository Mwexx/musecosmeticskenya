const Review = require('../models/Review');
const Order = require('../models/Order');
const mongoose = require('mongoose');

// List reviews for the admin dashboard.
exports.getAllReviews = async (req, res) => {
    try {
        const page = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
        const limit = 20;
        const [reviews, total] = await Promise.all([
            Review.find().populate('product', 'name').populate('user', 'name')
                .sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
            Review.countDocuments()
        ]);
        res.json({ success: true, data: reviews, pagination: { page, pages: Math.ceil(total / limit), total } });
    } catch (error) {
        console.error('Get all reviews error:', error);
        res.status(500).json({ success: false, message: 'Could not load reviews.' });
    }
};

// @desc    Get product reviews
// @route   GET /api/v1/reviews/product/:productId
// @access  Public
exports.getProductReviews = async (req, res) => {
    try {
        const { productId } = req.params;
        const { page = 1, limit = 10 } = req.query;

        if (!mongoose.Types.ObjectId.isValid(productId)) {
            return res.status(400).json({ success: false, message: 'Invalid product id.' });
        }

        const requestedLimit = Number.parseInt(limit, 10);
        const requestedPage = Number.parseInt(page, 10);
        const pageLimit = Number.isFinite(requestedLimit) && requestedLimit > 0 ? Math.min(requestedLimit, 50) : 10;
        const pageNumber = Number.isFinite(requestedPage) && requestedPage > 0 ? Math.min(requestedPage, 10000) : 1;
        const result = await Review.getProductReviews(productId, pageLimit, pageNumber);
        
        res.json({
            success: true,
            ...result
        });
        
    } catch (error) {
        console.error('Get reviews error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};

// @desc    Create review
// @route   POST /api/v1/reviews
// @access  Private
exports.createReview = async (req, res) => {
    try {
        const { product, rating, title, comment } = req.body;
        
        // Check if user already reviewed this product
        const existingReview = await Review.findOne({
            product,
            user: req.user._id
        });
        
        if (existingReview) {
            return res.status(400).json({
                success: false,
                message: 'You have already reviewed this product.'
            });
        }
        
        // Check if user purchased this product
        const order = await Order.findOne({
            user: req.user._id,
            status: 'completed',
            'items.product': product
        });
        
        const review = await Review.create({
            product,
            user: req.user._id,
            rating,
            title,
            comment,
            isVerified: !!order
        });
        
        res.status(201).json({
            success: true,
            message: 'Review added successfully!',
            data: review
        });
        
    } catch (error) {
        console.error('Create review error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};

// @desc    Update review
// @route   PUT /api/v1/reviews/:id
// @access  Private
exports.updateReview = async (req, res) => {
    try {
        const { rating, title, comment } = req.body;
        
        const review = await Review.findOne({
            _id: req.params.id,
            user: req.user._id
        });
        
        if (!review) {
            return res.status(404).json({
                success: false,
                message: 'Review not found.'
            });
        }
        
        review.rating = rating || review.rating;
        review.title = title || review.title;
        review.comment = comment || review.comment;
        await review.save();
        
        res.json({
            success: true,
            message: 'Review updated successfully!',
            data: review
        });
        
    } catch (error) {
        console.error('Update review error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};

// @desc    Delete review
// @route   DELETE /api/v1/reviews/:id
// @access  Private
exports.deleteReview = async (req, res) => {
    try {
        const review = await Review.findOne({
            _id: req.params.id,
            user: req.user._id
        });
        
        if (!review) {
            return res.status(404).json({
                success: false,
                message: 'Review not found.'
            });
        }
        
        await review.remove();
        
        res.json({
            success: true,
            message: 'Review deleted successfully!'
        });
        
    } catch (error) {
        console.error('Delete review error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};

// @desc    Mark review as helpful
// @route   POST /api/v1/reviews/:id/helpful
// @access  Private
exports.markHelpful = async (req, res) => {
    try {
        const review = await Review.findById(req.params.id);
        
        if (!review) {
            return res.status(404).json({
                success: false,
                message: 'Review not found.'
            });
        }
        
        await review.markHelpful(req.user._id);
        
        res.json({
            success: true,
            message: 'Thank you for your feedback!',
            data: review
        });
        
    } catch (error) {
        console.error('Mark helpful error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};

// @desc    Delete review (Admin)
// @route   DELETE /api/v1/reviews/:id/admin
// @access  Private/Admin
exports.deleteReviewAdmin = async (req, res) => {
    try {
        const review = await Review.findByIdAndDelete(req.params.id);
        
        if (!review) {
            return res.status(404).json({
                success: false,
                message: 'Review not found.'
            });
        }
        
        res.json({
            success: true,
            message: 'Review deleted successfully!'
        });
        
    } catch (error) {
        console.error('Delete review admin error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};
