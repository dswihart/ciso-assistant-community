import { fireEvent, render, screen } from '@testing-library/svelte';
import { expect, it, vi } from 'vitest';
import Question from '#lib/components/Forms/Question.svelte';

const show = (answers: Record<string, unknown>) => {
	const onDirty = vi.fn();
	const onChange = vi.fn();
	const questions = { q: { type: 'text', text: 'Why?' }, n: { type: 'number', text: 'How many?' } };
	render(Question, { questions, initialValue: answers, field: 'answers', onDirty, onChange });
	return { onDirty, onChange };
};

it('says when a typed answer is not saved, and when it is', async () => {
	const { onDirty, onChange } = show({ q: 'old', n: 0 });
	expect(onDirty).not.toHaveBeenCalledWith(true);
	const field = screen.getByRole('textbox');
	await fireEvent.input(field, { target: { value: 'typed' } });
	expect(onDirty).toHaveBeenLastCalledWith(true);
	await fireEvent.blur(field);
	expect(onChange).toHaveBeenCalledWith('q', 'typed');
	expect(onDirty).toHaveBeenLastCalledWith(false);
});
