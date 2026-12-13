import type { Config } from "tailwindcss";
import palette from "tailwindcss/colors";

export default {
	darkMode: ["class"],
	content: [
		"./pages/**/*.{ts,tsx}",
		"./components/**/*.{ts,tsx}",
		"./app/**/*.{ts,tsx}",
		"./src/**/*.{ts,tsx}",
	],
	prefix: "",
	theme: {
		container: {
			center: true,
			padding: '2rem',
			screens: {
				'2xl': '1400px'
			}
		},
		extend: {
			fontFamily: {
				'med-display': ['var(--med-display)'],
				'med-body': ['var(--med-body)'],
				'med-mono': ['var(--med-mono)'],
				sans: ['Nunito', 'system-ui', 'sans-serif'],
				display: ['Fredoka', 'system-ui', 'sans-serif'],
				serif: ['Fredoka', 'system-ui', 'sans-serif'],
				inter: ['Nunito', 'sans-serif'],
			},
			colors: {
				med: {
					primary: { DEFAULT: 'var(--med-primary)', dark: 'var(--med-primary-dark)', soft: 'var(--med-primary-soft)' },
					tint: 'var(--med-primary-tint)', aqua: 'var(--med-aqua)', ink: 'var(--med-ink)', ink2: 'var(--med-ink-2)',
					muted: 'var(--med-muted)', tertiary: 'var(--med-tertiary)', border: 'var(--med-border)', borderStrong: 'var(--med-border-strong)',
					hairline: 'var(--med-hairline)', bg: 'var(--med-bg)', card: 'var(--med-card)', track: 'var(--med-track)',
					success: 'var(--med-success)', successSoft: 'var(--med-success-soft)', attention: 'var(--med-attention)', attentionSoft: 'var(--med-attention-soft)',
					dark: 'var(--med-surface-dark)', dark2: 'var(--med-surface-dark-2)',
				},
				border: 'hsl(var(--border))',
				input: 'hsl(var(--input))',
				ring: 'hsl(var(--ring))',
				background: 'hsl(var(--background))',
				foreground: 'hsl(var(--foreground))',
				// The bare name is the theme colour (bg-amber); numbered shades (bg-amber-500) stay
				// Tailwind's own, which a plain string here would otherwise remove.
				teal: { ...palette.teal, DEFAULT: 'hsl(var(--teal))' },
				gold: 'hsl(var(--gold))',
				ink: 'hsl(var(--ink))',
				cream: 'hsl(var(--cream))',
				sky: { ...palette.sky, DEFAULT: 'hsl(var(--sky))' },
				purple: { ...palette.purple, DEFAULT: 'hsl(var(--purple))' },
				rose: { ...palette.rose, DEFAULT: 'hsl(var(--rose))' },
				amber: { ...palette.amber, DEFAULT: 'hsl(var(--amber))' },
				emerald: { ...palette.emerald, DEFAULT: 'hsl(var(--emerald))' },
				primary: {
					DEFAULT: 'hsl(var(--primary))',
					foreground: 'hsl(var(--primary-foreground))',
					soft: 'hsl(var(--primary-soft))'
				},
				secondary: {
					DEFAULT: 'hsl(var(--secondary))',
					foreground: 'hsl(var(--secondary-foreground))'
				},
				destructive: {
					DEFAULT: 'hsl(var(--destructive))',
					foreground: 'hsl(var(--destructive-foreground))'
				},
				muted: {
					DEFAULT: 'hsl(var(--muted))',
					foreground: 'hsl(var(--muted-foreground))'
				},
				accent: {
					DEFAULT: 'hsl(var(--accent))',
					foreground: 'hsl(var(--accent-foreground))'
				},
				popover: {
					DEFAULT: 'hsl(var(--popover))',
					foreground: 'hsl(var(--popover-foreground))'
				},
				card: {
					DEFAULT: 'hsl(var(--card))',
					foreground: 'hsl(var(--card-foreground))'
				},
				success: {
					DEFAULT: 'hsl(var(--success))',
					foreground: 'hsl(var(--success-foreground))'
				},
				warning: {
					DEFAULT: 'hsl(var(--warning))',
					foreground: 'hsl(var(--warning-foreground))'
				},
				'interview-active': {
					DEFAULT: 'hsl(var(--interview-active))',
					foreground: 'hsl(var(--interview-active-foreground))'
				},
				'interview-waiting': {
					DEFAULT: 'hsl(var(--interview-waiting))',
					foreground: 'hsl(var(--interview-waiting-foreground))'
				},
				winter: {
					DEFAULT: 'hsl(var(--winter))',
					soft: 'hsl(var(--winter-soft))',
					frost: 'hsl(var(--winter-frost))'
				},
				sidebar: {
					DEFAULT: 'hsl(var(--sidebar-background))',
					foreground: 'hsl(var(--sidebar-foreground))',
					primary: 'hsl(var(--sidebar-primary))',
					'primary-foreground': 'hsl(var(--sidebar-primary-foreground))',
					accent: 'hsl(var(--sidebar-accent))',
					'accent-foreground': 'hsl(var(--sidebar-accent-foreground))',
					border: 'hsl(var(--sidebar-border))',
					ring: 'hsl(var(--sidebar-ring))'
				}
			},
			borderRadius: {
				lg: 'var(--radius)',
				md: 'calc(var(--radius) - 2px)',
				sm: 'calc(var(--radius) - 4px)'
			},
			keyframes: {
				'accordion-down': {
					from: {
						height: '0'
					},
					to: {
						height: 'var(--radix-accordion-content-height)'
					}
				},
				'accordion-up': {
					from: {
						height: 'var(--radix-accordion-content-height)'
					},
					to: {
						height: '0'
					}
				},
				"spin-around": {
					"0%": {
						transform: "translateZ(0) rotate(0)",
					},
					"15%, 35%": {
						transform: "translateZ(0) rotate(90deg)",
					},
					"65%, 85%": {
						transform: "translateZ(0) rotate(270deg)",
					},
					"100%": {
						transform: "translateZ(0) rotate(360deg)",
					},
				},
				"shimmer-slide": {
					to: {
						transform: "translate(calc(100cqw - 100%), 0)",
					},
				},
			},
			animation: {
				'accordion-down': 'accordion-down 0.2s ease-out',
				'accordion-up': 'accordion-up 0.2s ease-out',
				"shimmer-slide": "shimmer-slide var(--speed) ease-in-out infinite alternate",
				"spin-around": "spin-around calc(var(--speed) * 2) infinite linear",
			}
		}
	},
	plugins: [require("tailwindcss-animate"), require("@tailwindcss/typography")],
} satisfies Config;
