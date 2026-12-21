# KUY! UMKM — NEXT PHASE PRODUCT EXPERIENCE ENHANCEMENT
## Product Requirements Documentation (PRD)

### ROLE

Act as a Principal Product Designer, Senior UI/UX Engineer, Product Strategist, and Frontend Architect.

We are entering a new development phase of KUY! UMKM.

The previous development phase is considered completed. The current task is to identify, document, and plan the next set of product improvements, particularly those involving:

- Visual refinement.
- Brand personalization.
- User experience enhancement.
- Product discovery and shopping experience.
- Form usability.
- Design consistency.
- User engagement.

This is not a request to randomly add UI components.

Every improvement must have a clear purpose, solve an actual usability problem, and contribute to a more polished product experience.

---

# 1. INITIAL PROJECT AUDIT

Before proposing changes, inspect the existing application.

Understand the current implementation, including:

1. Application architecture.
2. Existing design system.
3. Theme implementation.
4. Business niche selection.
5. Product management module.
6. Form and input components.
7. Website rendering system.
8. Website publishing mechanism.
9. Existing preview functionality, if any.
10. Existing user workflows.

Identify which features already exist, which are partially implemented, and which are completely missing.

IMPORTANT:

Do not propose duplicate functionality.

Do not assume that existing implementations are broken without inspecting them.

Build the next phase based on the actual project condition.

---

# 2. ADAPTIVE BRAND THEME SYSTEM

## Objective

Create a flexible theme system that allows users to personalize their website according to their business identity and selected business niche.

The theme system must not simply change the primary color.

It must influence the overall visual experience, including:

- Color palette.
- Typography.
- Component appearance.
- Button styles.
- Card styles.
- Background treatment.
- Section layouts.
- Visual hierarchy.
- Image presentation.
- Overall brand personality.

## 2.1 Theme Categories

Provide three primary visual directions.

### A. SIMPLE

Characteristics:
- Minimalist.
- Clean.
- Modern.
- Functional.
- Balanced whitespace.
- Neutral visual presentation.

Suitable for:
- General retail.
- Daily necessities.
- Multi-category stores.
- Businesses prioritizing clarity and efficiency.

### B. WARM

Characteristics:
- Friendly.
- Approachable.
- Comfortable.
- Organic visual elements.
- Warm color palettes.
- More human and personal brand expression.

Suitable for:
- Food and beverages.
- Homemade products.
- Artisan products.
- Local businesses.
- Lifestyle products.

### C. PROFESSIONAL

Characteristics:
- Refined.
- Trustworthy.
- Structured.
- Premium appearance.
- Strong typography.
- Controlled color usage.
- Clear information hierarchy.

Suitable for:
- Professional services.
- Technology products.
- Business-to-business services.
- Premium products.
- Businesses requiring a strong professional identity.

These categories are visual directions, not rigid templates.

Each category must support customization without losing its core identity.

## 2.2 Niche-Based Theme Recommendation

The system must recommend an appropriate theme based on the business niche selected by the user.

Example:

Food & Beverage:
- Recommended direction: Warm.
- Potential palette: Warm cream, terracotta, muted orange, earthy brown.
- Visual personality: Inviting, appetizing, friendly.

Fashion:
- Recommended direction: Simple or Professional.
- Potential palette depends on brand positioning.
- Visual personality: Editorial, stylish, visually expressive.

Technology:
- Recommended direction: Professional.
- Potential palette: Deep navy, cool blue, neutral gray.
- Visual personality: Modern, reliable, sophisticated.

Beauty & Skincare:
- Recommended direction: Warm or Professional.
- Potential palette: Muted blush, soft beige, sage, refined neutrals.
- Visual personality: Clean, elegant, calming.

These are initial recommendations, not mandatory assignments.

Users must always be able to select another theme manually.

The recommendation system must explain briefly why a particular theme is recommended.

## 2.3 Color Theory and Color Harmony

The theme engine must be designed with actual color theory principles.

Consider:

- Complementary color harmony.
- Analogous color harmony.
- Triadic color harmony.
- Monochromatic color harmony.
- Primary and secondary color relationships.
- Color temperature.
- Lightness and darkness (value).
- Saturation.
- Contrast.
- Background and foreground relationships.

Do not generate palettes by randomly selecting attractive colors.

Each palette must have a consistent visual relationship.

## 2.4 Brand Strategy and Positioning

The visual system must reflect the business positioning.

Understand the difference between:

- Affordable vs luxury.
- Mass market vs niche.
- Fast service vs artisan quality.
- Traditional vs contemporary.
- Playful vs sophisticated.
- Friendly vs authoritative.

The selected theme should communicate the intended brand personality.

A premium product should not automatically receive a generic luxury-black-and-gold palette.

A local food business should not automatically receive an overly colorful design.

Visual decisions must be contextual.

## 2.5 UI/UX and Visual Hierarchy

Every generated theme must maintain:

- Readable typography.
- Sufficient color contrast.
- Clear CTA hierarchy.
- Accessible button states.
- Consistent component styling.
- Distinguishable interactive elements.
- Comfortable reading experience.

Follow WCAG contrast guidelines where applicable.

Target:
- Normal text: minimum contrast ratio 4.5:1.
- Large text: minimum contrast ratio 3:1.

Do not sacrifice accessibility for aesthetic appearance.

## 2.6 Color Psychology and Cultural Context

Consider audience psychology and Indonesian cultural context.

Examples:

- Red can communicate urgency, promotion, appetite, or spicy food depending on context.
- Green can communicate freshness, nature, health, or growth.
- Blue can communicate trust, stability, and professionalism.
- Orange can communicate friendliness, energy, and affordability.
- Neutral earth tones can communicate authenticity and handcrafted quality.

Never interpret color psychology as an absolute rule.

The same color can communicate different meanings depending on its combination, industry, audience, and brand positioning.

## 2.7 Theme Customization

Users should be able to:

- Select a recommended theme.
- Change themes manually.
- Preview different palettes.
- Customize selected brand colors where supported.
- Maintain consistent styling across website components.

Theme changes must not destroy existing content or layout configurations.

---

# 3. WEBSITE PREVIEW SYSTEM

## Objective

Allow users to preview their website before publishing changes to the live website.

This is an essential part of the website-building experience.

Users must be able to evaluate the result before making it publicly available.

## 3.1 Preview Capabilities

Provide an accessible preview action from the website management interface.

Support:

- Desktop preview.
- Tablet preview.
- Mobile preview.

The preview should accurately represent the actual website.

Do not create a separate mockup renderer that looks different from the production website.

Whenever possible, reuse the same rendering components and design configuration.

## 3.2 Draft and Published State

Introduce a clear separation between:

- Current published configuration.
- Unpublished changes.
- Preview state.

Users must be able to modify their website without immediately affecting the live version.

Expected workflow:

1. User edits website content or appearance.
2. Changes are saved as a draft.
3. User opens preview.
4. User checks desktop, tablet, and mobile presentation.
5. User confirms the result.
6. User publishes the changes.
7. The live website reflects the published version.

## 3.3 Publishing Safety

Provide clear publishing feedback.

Requirements:

- Confirmation before publishing.
- Indication of unpublished changes.
- Loading state during publishing.
- Success and failure feedback.
- Protection against accidental publishing.
- Clear distinction between draft and published versions.

Do not overwrite published content merely because a user opens the preview.

Inspect the existing saving and publishing architecture before deciding how draft versioning should be implemented.

Do not introduce unnecessary database changes.

If a schema modification is required, document the reason and migration implications first.

---

# 4. MARKETPLACE-STYLE PRODUCT MANAGEMENT EXPERIENCE

## Objective

Redesign the product management module so that it feels like a modern marketplace catalog rather than a traditional administrative CRUD table.

The goal is to make product management more intuitive, visual, and enjoyable.

IMPORTANT:

This is still an administrative product management module, not necessarily a public marketplace.

Its interaction and information presentation should borrow the best patterns from modern e-commerce platforms.

## 4.1 Product Discovery Interface

Provide:

- Prominent search bar.
- Product catalog.
- Product image thumbnails.
- Product names.
- Prices.
- Product categories.
- Stock information.
- Product status.
- Promotion indicators.
- Contextual actions.

Search must be easily accessible.

Users should be able to locate products without navigating through complicated filters.

## 4.2 Product Catalog

Create an organized catalog experience.

Support:

- Grid view.
- List view where appropriate.
- Product filtering.
- Category filtering.
- Sorting.
- Pagination or efficient loading.
- Product status filtering.
- Bulk product selection.

Product cards should prioritize:

1. Product image.
2. Product name.
3. Selling price.
4. Promotion information.
5. Stock status.
6. Quick actions.

Avoid overcrowding product cards with unnecessary information.

## 4.3 Promotions and Featured Products

Create dedicated visual treatments for:

- Products currently on promotion.
- Discounted products.
- Featured products.
- Best-selling products, if supported by actual sales data.
- New products.
- Products with low stock.

Promotion indicators must be visually distinguishable.

Examples:

- Discount badges.
- Original price with strikethrough.
- Promotional price.
- Promotion period.
- Active or inactive promotion status.

Do not invent sales metrics or product performance data.

Use existing business data and APIs.

## 4.4 Product Management Actions

Ensure that existing product functionality remains intact.

Support existing operations such as:

- Create product.
- Edit product.
- Delete product.
- Update product images.
- Manage categories.
- Manage prices.
- Manage stock.
- Manage product visibility.
- Manage promotions.

The visual redesign must not compromise existing product workflows.

## 4.5 Product Detail and Editing Experience

Product editing should be organized into understandable sections.

Consider:

- Basic information.
- Product images.
- Pricing.
- Inventory.
- Categories.
- Promotions.
- Visibility and publication status.

Use appropriate forms and contextual validation.

Avoid overwhelming users with a single excessively long form.

---

# 5. SMART SEARCHABLE SELECT COMPONENTS

## Objective

Standardize select inputs across the entire application.

This requirement applies to all relevant forms, filters, settings, and management interfaces.

### Mandatory Rule

Whenever a select input contains more than five available options, use a searchable select component.

Threshold:

- 1–5 options: Standard select is acceptable.
- More than 5 options: Searchable select is required.

## 5.1 Searchable Select Features

The component must support:

- Typing to search options.
- Case-insensitive matching.
- Clear selected state.
- Keyboard navigation.
- Empty search results.
- Clear selection where applicable.
- Disabled options.
- Loading state for asynchronous data.
- Proper positioning and overflow handling.

## 5.2 Large Data Sets

For large datasets, consider:

- Debounced search.
- Server-side search.
- Pagination.
- Virtualized options when necessary.

Do not load thousands of options into the browser unnecessarily.

## 5.3 Multi-Select

Where multiple selections are supported, provide a usable multi-select experience.

Consider:
- Searchable options.
- Selected item indicators.
- Removable selected chips.
- Select all when appropriate.
- Clear all where appropriate.

## 5.4 Global Component Consistency

Do not implement separate searchable select solutions for different pages.

Create or improve a shared reusable component.

Audit all existing select inputs to ensure that the five-option rule is applied consistently.

Do not replace unrelated controls such as date pickers or specialized selection components unnecessarily.

---

# 6. DESIGN CONSISTENCY AND USER EXPERIENCE POLISH

The four main requirements must be integrated into the existing KUY! UMKM design system.

Review:

- Spacing consistency.
- Typography hierarchy.
- Border radius.
- Button sizing.
- Icon consistency.
- Card composition.
- Input styling.
- Modal behavior.
- Dropdown behavior.
- Loading feedback.
- Empty states.
- Error states.
- Responsive behavior.

Pay particular attention to microinteractions.

The interface should feel polished, responsive, and predictable.

Avoid excessive animation and decorative elements that negatively affect productivity.

Every interaction should provide appropriate feedback.

---

# 7. RESPONSIVE REQUIREMENTS

All new and redesigned components must work across:

- Desktop.
- Tablet.
- Mobile.

The website preview must accurately represent each viewport.

The product catalog must have an appropriate mobile presentation.

Forms, searchable selects, dropdowns, and dialogs must be touch-friendly.

Never force desktop layouts into narrow mobile screens.

---

# 8. TECHNICAL AND ARCHITECTURAL CONSTRAINTS

Before implementing the requirements, inspect the existing architecture.

Mandatory constraints:

1. Preserve existing business logic.
2. Preserve existing API contracts.
3. Preserve authentication and authorization.
4. Preserve existing product data.
5. Preserve existing routes.
6. Avoid unnecessary dependencies.
7. Reuse existing design system components.
8. Avoid duplicate implementations.
9. Avoid breaking existing website publishing functionality.
10. Maintain backward compatibility where possible.

Do not introduce database changes without technical justification.

Do not replace existing working implementations simply because a new approach looks cleaner.

---

# 9. IMPLEMENTATION PRIORITY

Organize the work into the following stages.

### Stage 1 — Theme Architecture

- Audit current theme implementation.
- Design the three theme directions.
- Define niche-based recommendations.
- Establish color generation and validation rules.
- Implement theme customization.

### Stage 2 — Website Preview

- Implement draft and published state handling.
- Implement desktop, tablet, and mobile previews.
- Ensure preview parity with the actual website.
- Implement safe publishing workflow.

### Stage 3 — Product Management Experience

- Redesign product catalog.
- Implement search and filters.
- Improve product cards.
- Add promotion visual treatments.
- Improve product editing workflows.

### Stage 4 — Searchable Select Standardization

- Audit all select components.
- Implement shared searchable select.
- Apply the five-option threshold.
- Verify keyboard and mobile interactions.

### Stage 5 — UX Refinement and Quality Assurance

- Review all implemented features.
- Improve interaction consistency.
- Check accessibility.
- Test responsive behavior.
- Run functional regression tests.

---

# 10. DELIVERABLE: PRODUCT REQUIREMENTS DOCUMENT

For this task, create a Markdown document named:

`PR_NEXT_PHASE.md`

Recommended location:

`docs/PR_NEXT_PHASE.md`

The document must contain:

1. Project context.
2. Current implementation findings.
3. Problems and opportunities.
4. Product objectives.
5. Detailed feature requirements.
6. User stories.
7. Functional requirements.
8. Non-functional requirements.
9. UX/UI expectations.
10. Technical considerations.
11. Dependencies.
12. Acceptance criteria.
13. Implementation stages.
14. Testing strategy.
15. Potential risks.
16. Definition of Done.

Each requirement must be testable.

Avoid vague statements such as "make the UI better" without explaining what better means.

Clearly distinguish:
- Existing functionality.
- Required improvements.
- New functionality.
- Optional recommendations.

If a requirement depends on an unknown existing implementation, mark it as requiring further technical verification.

Do not fabricate current project capabilities.

---

# FINAL INSTRUCTION

The immediate deliverable is the complete `PR_NEXT_PHASE.md` document.

Do not immediately implement all features.

First, thoroughly inspect the project and produce a technically grounded Product Requirements Document.

The document must be detailed enough that another developer or AI coding agent can execute the implementation without guessing the intended behavior.

Think like a product team preparing a real SaaS product for its next release.

KUY! UMKM must continue evolving into a professional, approachable, and enjoyable platform for Indonesian business owners.