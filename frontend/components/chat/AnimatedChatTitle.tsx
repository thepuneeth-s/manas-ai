'use client';

import { useEffect, useRef, useState } from 'react';

type AnimatedChatTitleProps = {
	title: string;
	className?: string;
	animateOnChange?: boolean;
};

export function AnimatedChatTitle({
	title,
	className,
	animateOnChange = true,
}: AnimatedChatTitleProps) {
	const [displayTitle, setDisplayTitle] = useState(title);
	const animationRef = useRef<number | null>(null);
	const previousTitleRef = useRef(title);

	useEffect(() => {
		if (!animateOnChange || previousTitleRef.current === title) {
			setDisplayTitle(title);
			previousTitleRef.current = title;
			return;
		}

		if (animationRef.current) {
			window.clearInterval(animationRef.current);
		}

		const total = Math.max(1, title.length);
		const stepMs = Math.max(18, Math.min(60, Math.round(420 / total)));
		let index = 0;

		setDisplayTitle('');
		animationRef.current = window.setInterval(() => {
			index += 1;
			setDisplayTitle(title.slice(0, index));

			if (index >= total) {
				if (animationRef.current) {
					window.clearInterval(animationRef.current);
					animationRef.current = null;
				}
				previousTitleRef.current = title;
			}
		}, stepMs);

		return () => {
			if (animationRef.current) {
				window.clearInterval(animationRef.current);
				animationRef.current = null;
			}
		};
	}, [animateOnChange, title]);

	useEffect(() => {
		return () => {
			if (animationRef.current) {
				window.clearInterval(animationRef.current);
			}
		};
	}, []);

	return <span className={className}>{displayTitle}</span>;
}