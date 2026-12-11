const { body } = require('express-validator');

const updateCompanyValidator = [
  body('name').optional().trim().notEmpty().withMessage('Company name cannot be empty'),
  body('email').optional({ values: 'falsy' }).isEmail().withMessage('Please provide a valid email address'),
  body('defaultVatRate').optional({ values: 'falsy' }).isNumeric().withMessage('Default VAT rate must be a number'),
  body('invoicePrefix').optional().isString().trim(),
  body('nextInvoiceNumber').optional({ values: 'falsy' }).isInt({ min: 1 }).withMessage('Next invoice number must be at least 1'),
  body('invoiceTemplate').optional().isIn(['professional', 'modern', 'simple']).withMessage('Invalid template type')
];

module.exports = {
  updateCompanyValidator
};
