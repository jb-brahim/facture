const Company = require('../models/Company');
const Counter = require('../models/Counter');
const { sendSuccess, sendError } = require('../utils/response');

// @desc    Get company profile
// @route   GET /api/company
// @access  Private
const getCompany = async (req, res, next) => {
  try {
    const company = await Company.findById(req.companyId);
    if (!company) {
      return sendError(res, 'Company profile not found', 404);
    }

    const year = new Date().getFullYear();
    const counter = await Counter.findOne({ companyId: req.companyId, year });
    const companyData = company.toObject();
    companyData.nextInvoiceNumber = (counter?.seq || 0) + 1;

    return sendSuccess(res, companyData, 'Company profile retrieved');
  } catch (error) {
    next(error);
  }
};

// @desc    Update company profile
// @route   PUT /api/company
// @access  Private (Owner/Admin)
const updateCompany = async (req, res, next) => {
  try {
    const { nextInvoiceNumber, ...companyUpdates } = req.body;

    if (nextInvoiceNumber !== undefined) {
      const parsedNext = Math.max(1, Math.floor(Number(nextInvoiceNumber) || 1));
      const year = new Date().getFullYear();
      await Counter.findOneAndUpdate(
        { companyId: req.companyId, year },
        { $set: { seq: parsedNext - 1 } },
        { new: true, upsert: true }
      );
      companyUpdates.nextInvoiceNumber = parsedNext;
    }

    const company = await Company.findByIdAndUpdate(
      req.companyId,
      { $set: companyUpdates },
      { new: true, runValidators: true }
    );

    if (!company) {
      return sendError(res, 'Company profile not found', 404);
    }

    const year = new Date().getFullYear();
    const counter = await Counter.findOne({ companyId: req.companyId, year });
    const companyData = company.toObject();
    companyData.nextInvoiceNumber = (counter?.seq || 0) + 1;

    return sendSuccess(res, companyData, 'Company profile updated successfully');
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getCompany,
  updateCompany
};
