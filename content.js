(function () {
  'use strict';

  // Fields to auto-fill with "0" if empty when an error is returned.
  // Sourced from the actual HTML response of the transition dialog.
  const NUMERIC_FIELDS_TO_FILL = [
    'customfield_10016',  // Story Points
    'customfield_16032',  // Expected effort (Days) without AI
    'customfield_16033',  // Actual effort (Days) with AI
    'customfield_17140',  // QE effort estimates in days (without AI)
    'customfield_17141',  // QE actual efforts (with AI)
    'customfield_16034',  // % Code Generated using AI
    'customfield_12368',  // Estimated days (with copilot)
    'customfield_12370',  // Productivity gained (in days)
    'customfield_10065',  // Coarse Estimate for Development
    'customfield_10066',  // Coarse estimate for UI
  ];

  let autoSubmitPending = false;

  // Watch for the Jira transition dialog being injected into the DOM
  const observer = new MutationObserver(() => {
    const form = document.getElementById('issue-workflow-transition');
    if (form && !form.dataset.zfAttached) {
      form.dataset.zfAttached = 'true';
      attachFormInterceptor(form);
    }
  });

  observer.observe(document.body, { childList: true, subtree: true });

  function attachFormInterceptor(form) {
    form.addEventListener('submit', function (e) {
      if (autoSubmitPending) {
        // This is our programmatic re-submit after filling zeros — allow it
        autoSubmitPending = false;
        return;
      }

      // Intercept the first user-triggered submit
      e.preventDefault();
      e.stopImmediatePropagation();

      submitFormViaFetch(form);
    }, true); // useCapture = true to fire before Jira's own listeners
  }

  async function submitFormViaFetch(form) {
    const formData = new FormData(form);
    const action = form.action;

    try {
      console.log('[Jira Zero-Fill] Intercepted form submit, sending via fetch...');
      const response = await fetch(action, {
        method: 'POST',
        body: new URLSearchParams(formData), // Jira expects application/x-www-form-urlencoded
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'X-Requested-With': 'XMLHttpRequest',
          'X-AUSERNAME': 'unknown', // Jira AJAX header
        },
        credentials: 'include',
      });

      console.log('[Jira Zero-Fill] Fetch response status:', response.status);
      const html = await response.text();
      const hasErrors = checkForValidationErrors(html);

      if (hasErrors) {
        console.log('[Jira Zero-Fill] Validation errors detected. Filling empty fields with 0...');
        fillEmptyNumericFields(form, html);
        showFillNotification();

        // Re-submit after a short delay so user sees the notification
        setTimeout(() => {
          autoSubmitPending = true;
          form.requestSubmit(); // triggers native submit, bypassing our interceptor flag
        }, 800);

      } else {
        // No errors — transition succeeded. Only reload if status is 200
        console.log('[Jira Zero-Fill] Transition successful.');
        if (response.status === 200) {
          handleSuccess(form);
        } else {
          console.warn('[Jira Zero-Fill] Unexpected response status, not reloading.');
        }
      }

    } catch (err) {
      console.error('[Jira Zero-Fill] Fetch error:', err);
      // Fall back to normal submit
      autoSubmitPending = true;
      form.requestSubmit();
    }
  }

  function checkForValidationErrors(html) {
    return html.includes('aui-message error') ||
           html.includes('Field') && html.includes('is required') ||
           html.includes('Please add value for');
  }

  function fillEmptyNumericFields(form, responseHtml) {
    // Strategy 1: Fill our known numeric fields if they're empty
    NUMERIC_FIELDS_TO_FILL.forEach(fieldId => {
      const input = form.querySelector(`#${fieldId}`);
      if (input && (input.value === '' || input.value === null)) {
        input.value = '0';
        // Trigger change event so Jira's JS picks up the new value
        input.dispatchEvent(new Event('change', { bubbles: true }));
        input.dispatchEvent(new Event('input', { bubbles: true }));
        console.log(`[Jira Zero-Fill] Set ${fieldId} = 0`);
      }
    });

    // Strategy 2: Parse the error messages from the response HTML to find
    // any additional field names that might be missing, then match them
    // to inputs in the form by label text.
    const parser = new DOMParser();
    const doc = parser.parseFromString(responseHtml, 'text/html');
    const errorMessages = doc.querySelectorAll('.aui-message.error p');

    errorMessages.forEach(p => {
      const text = p.textContent.trim();
      // Extract field name from "Please add value for [Field Name]"
      const match = text.match(/\[(.+?)\]/);
      if (match) {
        const fieldLabel = match[1].toLowerCase().trim();
        tryFillByLabel(form, fieldLabel);
      }
    });
  }

  function tryFillByLabel(form, labelText) {
    const labels = form.querySelectorAll('label');
    labels.forEach(label => {
      if (label.textContent.toLowerCase().includes(labelText)) {
        const fieldId = label.getAttribute('for');
        if (fieldId) {
          const input = form.querySelector(`#${fieldId}`);
          if (input && input.type === 'text' && (input.value === '' || input.value === null)) {
            input.value = '0';
            input.dispatchEvent(new Event('change', { bubbles: true }));
            input.dispatchEvent(new Event('input', { bubbles: true }));
            console.log(`[Jira Zero-Fill] Set ${fieldId} (matched by label "${labelText}") = 0`);
          }
        }
      }
    });
  }

  function showFillNotification() {
    // Create a brief toast notification in the dialog
    const existing = document.getElementById('zf-toast');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.id = 'zf-toast';
    toast.textContent = '⚡ Required fields auto-filled with 0. Re-submitting...';
    toast.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: #0052CC;
      color: white;
      padding: 12px 20px;
      border-radius: 4px;
      font-size: 14px;
      z-index: 99999;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    `;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
  }

  function handleSuccess(form) {
    // Close dialog and reload issue page
    const cancelLink = form.querySelector('.cancel');
    if (cancelLink) {
      window.location.reload();
    } else {
      window.location.reload();
    }
  }

})();
