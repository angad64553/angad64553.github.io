/* Contact form: checks the fields, sends through Web3Forms and reports what happened. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function startContactForm(form) {
    if (!form) return;
    form.noValidate = true;      // this script explains problems next to each field instead
    const status = form.querySelector('#form-status');
    const button = form.querySelector('button[type="submit"]');
    const label = button.querySelector('span');
    const required = [...form.querySelectorAll('[required]')];

    const isValid = (field) => {
        const value = field.value.trim();
        return field.type === 'email' ? EMAIL.test(value) : value !== '';
    };
    const mark = (field) => {
        const valid = isValid(field);
        field.closest('.field').classList.toggle('is-invalid', !valid);
        field.setAttribute('aria-invalid', String(!valid));
        // Screen readers hear the explanation only while it applies.
        if (valid) field.removeAttribute('aria-describedby'); else field.setAttribute('aria-describedby', `${field.id}-error`);
        return valid;
    };
    const report = (kind, ...content) => {
        status.className = `form-status${kind ? ` is-${kind}` : ''}`;
        status.replaceChildren(...content);
    };

    required.forEach((field) => {
        field.addEventListener('blur', () => { if (field.value) mark(field); });
        field.addEventListener('input', () => {
            if (field.closest('.is-invalid') && mark(field) && !form.querySelector('.is-invalid')) report('');
        });
    });

    let sending = false;
    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (sending) return;
        const wrong = required.filter((field) => !mark(field));
        if (wrong.length) {
            wrong[0].focus();
            report('bad', 'Please complete the highlighted fields.');
            return;
        }
        // Not `disabled`, which would drop the keyboard focus from the button.
        sending = true;
        button.setAttribute('aria-disabled', 'true');
        label.textContent = 'Sending';
        report('', 'Sending your message.');
        try {
            const response = await fetch(form.action, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify(Object.fromEntries(new FormData(form)))
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || result.success !== true) throw new Error('rejected');
            form.reset();
            required.forEach((field) => { field.closest('.field').classList.remove('is-invalid'); field.removeAttribute('aria-invalid'); });
            report('good', 'Message sent. I’ll get back to you soon.');
        } catch (error) {
            const mail = document.createElement('a');
            mail.href = 'mailto:angad64553@gmail.com';
            mail.textContent = 'Email me directly';
            report('bad', 'That didn’t send. ', mail, ' instead.');
        } finally {
            sending = false;
            button.removeAttribute('aria-disabled');
            label.textContent = 'Send message';
        }
    });
}
