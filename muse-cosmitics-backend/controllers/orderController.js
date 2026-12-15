const Order = require('../models/Order');
const Product = require('../models/Product');
const Cart = require('../models/Cart');
const mongoose = require('mongoose');
const { sendEmail } = require('../config/email');
const { orderConfirmationTemplate, orderStatusUpdateTemplate } = require('../utils/emailTemplates');
const { generateOrderNumber } = require('../utils/helpers');

// @desc    Create new order
// @route   POST /api/v1/orders
// @access  Private
exports.createOrder = async (req, res) => {
    try {
        const { items, deliveryAddress, town, county, phone, paymentMethod, deliveryInstructions } = req.body;
        
        if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
            return res.status(400).json({
                success: false,
                message: 'Your order must contain between 1 and 50 items.'
            });
        }
        if (items.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
            return res.status(400).json({ success: false, message: 'One or more order items are invalid.' });
        }

        if (typeof deliveryAddress !== 'string' || deliveryAddress.trim().length < 5 || deliveryAddress.trim().length > 300) {
            return res.status(400).json({ success: false, message: 'Enter a valid delivery address.' });
        }

        if (typeof phone !== 'string' || !/^((\+254)|0)?[17]\d{8}$/.test(phone.replace(/\s/g, ''))) {
            return res.status(400).json({ success: false, message: 'Enter a valid Kenyan phone number.' });
        }

        const allowedPaymentMethods = ['mpesa', 'cash', 'bank'];
        const selectedPaymentMethod = paymentMethod || 'mpesa';
        if (!allowedPaymentMethods.includes(selectedPaymentMethod)) {
            return res.status(400).json({ success: false, message: 'Select a valid payment method.' });
        }

        if (deliveryInstructions && (typeof deliveryInstructions !== 'string' || deliveryInstructions.length > 500)) {
            return res.status(400).json({ success: false, message: 'Delivery instructions must be 500 characters or fewer.' });
        }
        
        // Validate products and calculate total
        const orderItems = [];
        let subtotal = 0;
        
        for (const item of items) {
            const hasValidProductId = typeof item.product === 'string' && mongoose.Types.ObjectId.isValid(item.product);
            if (!hasValidProductId &&
                (typeof item.name !== 'string' || item.name.trim().length < 1 || item.name.length > 120)) {
                return res.status(400).json({ success: false, message: 'Each item must identify a valid product.' });
            }
            if (item.size !== undefined && (typeof item.size !== 'string' || item.size.trim().length > 80)) {
                return res.status(400).json({ success: false, message: 'Select a valid product size.' });
            }

            const quantity = Number(item.quantity);
            if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
                return res.status(400).json({
                    success: false,
                    message: 'Quantity must be a whole number between 1 and 100.'
                });
            }

            let product = null;

            if (hasValidProductId) {
                product = await Product.findById(item.product);
            }

            if (!product && item.name) {
                product = await Product.findOne({
                    name: new RegExp(`^${item.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i')
                });
            }
            
            if (!product || !product.isActive) {
                return res.status(404).json({
                    success: false,
                    message: `Product ${item.name || item.product} not found or inactive.`
                });
            }
            
            if (product.stock < quantity) {
                return res.status(400).json({
                    success: false,
                    message: `Insufficient stock for ${product.name}`
                });
            }
            
            const selectedSize = (typeof item.size === 'string' && item.size.trim()) || product.sizes?.[0]?.size || 'Standard';
            const sizeEntry = Array.isArray(product.sizes)
                ? product.sizes.find(size => size.size === selectedSize)
                : null;
            if (Array.isArray(product.sizes) && product.sizes.length > 0 && !sizeEntry) {
                return res.status(400).json({ success: false, message: `Select an available size for ${product.name}.` });
            }
            if (sizeEntry && Number(sizeEntry.stock) >= 0 && Number(sizeEntry.stock) < quantity) {
                return res.status(400).json({
                    success: false,
                    message: `Insufficient stock for ${product.name} (${selectedSize})`
                });
            }
            const unitPrice = Number(sizeEntry?.price ?? product.price);
            if (!Number.isFinite(unitPrice) || unitPrice < 0) {
                return res.status(400).json({
                    success: false,
                    message: `Invalid price for ${product.name}`
                });
            }

            orderItems.push({
                product: product._id,
                name: product.name,
                size: selectedSize,
                price: unitPrice,
                quantity,
                image: product.image
            });
            
            subtotal += unitPrice * quantity;
            
            // Update product stock
            product.stock -= quantity;
            if (sizeEntry && Number(sizeEntry.stock) >= quantity) {
                sizeEntry.stock -= quantity;
            }
            await product.save();
        }
        
        // Calculate delivery fee
        const deliveryFee = subtotal >= 1000 ? 0 : 150;
        const total = subtotal + deliveryFee;
        
        // Create order
        const order = await Order.create({
            orderNumber: generateOrderNumber(),
            user: req.user._id,
            items: orderItems,
            deliveryAddress: deliveryAddress.trim(),
            town: typeof town === 'string' ? town.trim().slice(0, 80) : 'Nakuru',
            county: typeof county === 'string' ? county.trim().slice(0, 80) : 'Nakuru',
            phone: phone.replace(/\s/g, ''),
            email: req.user.email,
            paymentMethod: selectedPaymentMethod,
            deliveryInstructions: typeof deliveryInstructions === 'string' ? deliveryInstructions.trim() : '',
            total,
            deliveryFee
        });
        
        // Clear user's cart
        await Cart.findOneAndUpdate({ user: req.user._id }, { items: [] });
        
        // Send confirmation email
        try {
            await sendEmail({
                to: req.user.email,
                subject: 'Order Confirmation - Muse Cosmetics',
                html: orderConfirmationTemplate(req.user.name, order.orderNumber, total)
            });
        } catch (error) {
            console.error('Email send failed:', error);
        }
        
        res.status(201).json({
            success: true,
            message: 'Order placed successfully!',
            data: {
                orderId: order._id,
                orderNumber: order.orderNumber,
                total: order.total,
                deliveryFee: order.deliveryFee
            }
        });
        
    } catch (error) {
        console.error('Create order error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};

// @desc    Get user orders
// @route   GET /api/v1/orders/my-orders
// @access  Private
exports.getUserOrders = async (req, res) => {
    try {
        const orders = await Order.find({ user: req.user._id }).sort({ createdAt: -1 });
        
        res.json({
            success: true,
            count: orders.length,
            data: orders
        });
        
    } catch (error) {
        console.error('Get user orders error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};

// @desc    Get single order
// @route   GET /api/v1/orders/:id
// @access  Private
exports.getOrder = async (req, res) => {
    try {
        const order = await Order.findById(req.params.id);
        
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found.'
            });
        }
        
        // Check ownership or admin
        if (order.user.toString() !== req.user._id.toString() && req.user.role !== 'admin') {
            return res.status(403).json({
                success: false,
                message: 'Access denied.'
            });
        }
        
        res.json({
            success: true,
            data: order
        });
        
    } catch (error) {
        console.error('Get order error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};

// @desc    Get all orders
// @route   GET /api/v1/orders
// @access  Private/Admin
exports.getAllOrders = async (req, res) => {
    try {
        const { status, page = 1, limit = 50 } = req.query;
        
        const query = {};
        if (status) query.status = status;
        
        const orders = await Order.find(query)
            .populate('user', 'name email phone')
            .sort({ createdAt: -1 })
            .limit(parseInt(limit))
            .skip((parseInt(page) - 1) * parseInt(limit));
        
        const total = await Order.countDocuments(query);
        
        res.json({
            success: true,
            count: orders.length,
            pagination: {
                page: parseInt(page),
                limit: parseInt(limit),
                total,
                pages: Math.ceil(total / parseInt(limit))
            },
            data: orders
        });
        
    } catch (error) {
        console.error('Get all orders error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};

// @desc    Update order status
// @route   PUT /api/v1/orders/:id/status
// @access  Private/Admin
exports.updateOrderStatus = async (req, res) => {
    try {
        const { status } = req.body;
        
        const order = await Order.findByIdAndUpdate(
            req.params.id,
            { 
                status,
                ...(status === 'completed' && { deliveredAt: new Date() }),
                ...(status === 'cancelled' && { cancelledAt: new Date() })
            },
            { new: true, runValidators: true }
        ).populate('user', 'name email');
        
        if (!order) {
            return res.status(404).json({
                success: false,
                message: 'Order not found.'
            });
        }

        try {
            const customerName = order.user?.name || 'Customer';
            await sendEmail({
                to: order.email,
                subject: `Muse Cosmetics order ${status}`,
                html: orderStatusUpdateTemplate(customerName, order.orderNumber, status)
            });
        } catch (emailError) {
            console.error('Order status email failed:', emailError);
        }
        
        res.json({
            success: true,
            message: 'Order status updated successfully!',
            data: order
        });
        
    } catch (error) {
        console.error('Update order status error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};

// @desc    Get order statistics
// @route   GET /api/v1/orders/stats
// @access  Private/Admin
exports.getOrderStats = async (req, res) => {
    try {
        const stats = await Order.getStats();
        
        res.json({
            success: true,
            data: stats
        });
        
    } catch (error) {
        console.error('Get order stats error:', error);
        res.status(500).json({
            success: false,
            message: 'Server error.',
            error: 'An unexpected error occurred.'
        });
    }
};
