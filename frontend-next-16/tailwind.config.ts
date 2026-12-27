// Note: Avoid strict typing here to permit plugin-specific theme extensions (e.g., typography)

const config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
	'./src/components/ui/**/*.{js,ts,jsx,tsx,mdx}',
	'./src/components/ui/*.{js,ts,jsx,tsx,mdx}',
		'./src/constants/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components-parser/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components-markdown/**/*.{js,ts,jsx,tsx,mdx}',
    './src/features/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components-epub/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components-forum/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/*.{js,ts,jsx,tsx,mdx}',
  ],
	theme: {
  	extend: {
  		fontFamily: {
  			jp: [
  				'var(--font-noto-jp)',
  				'Noto Sans JP',
  				'Hiragino Kaku Gothic ProN',
  				'Yu Gothic',
  				'Meiryo',
  				'sans-serif',
  			],
  		},
  		minWidth: {
  			'250': '250px',
  			'300': '300px',
  			'1000': '1000px'
  		},
  		colors: {
  			primary: {
  				DEFAULT: 'hsl(var(--primary))',
  				foreground: 'hsl(var(--primary-foreground))'
  			},
  			secondary: {
  				DEFAULT: 'hsl(var(--secondary))',
  				foreground: 'hsl(var(--secondary-foreground))'
  			},
  			//green: '#BDFF00',
  			background: 'hsl(var(--background))',
  			foreground: 'hsl(var(--foreground))',
  			card: {
  				DEFAULT: 'hsl(var(--card))',
  				foreground: 'hsl(var(--card-foreground))'
  			},
  			popover: {
  				DEFAULT: 'hsl(var(--popover))',
  				foreground: 'hsl(var(--popover-foreground))'
  			},
  			muted: {
  				DEFAULT: 'hsl(var(--muted))',
  				foreground: 'hsl(var(--muted-foreground))'
  			},
  			accent: {
  				DEFAULT: 'hsl(var(--accent))',
  				foreground: 'hsl(var(--accent-foreground))'
  			},
  			destructive: {
  				DEFAULT: 'hsl(var(--destructive))',
  				foreground: 'hsl(var(--destructive-foreground))'
  			},
  			border: 'hsl(var(--border))',
  			input: 'hsl(var(--input))',
  			ring: 'hsl(var(--ring))',
  			chart: {
  				'1': 'hsl(var(--chart-1))',
  				'2': 'hsl(var(--chart-2))',
  				'3': 'hsl(var(--chart-3))',
  				'4': 'hsl(var(--chart-4))',
  				'5': 'hsl(var(--chart-5))'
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
  			},
				// Nord color palette for dark theme support
				nord0: '#2e3440',
				nord1: '#3b4252',
				nord2: '#434c5e',
				nord3: '#4c566a',
				nord4: '#d8dee9',
				nord5: '#e5e9f0',
				nord6: '#eceff4',
				nord7: '#8fbcbb',
				nord8: '#88c0d0',
				nord9: '#81a1c1',
				nord10: '#5e81ac',
				nord11: '#bf616a',
				nord12: '#d08770',
				nord13: '#ebcb8b',
				nord14: '#a3be8c',
				nord15: '#b48ead',
  			// Custom pastel color palette for flashcards
  			pastel: {
  				blue: {
  					50: '#f0f9ff',
  					100: '#e0f2fe',
  					200: '#bae6fd',
  					300: '#7dd3fc',
  					400: '#38bdf8',
  					500: '#0ea5e9',
  					600: '#0284c7',
  					700: '#0369a1',
  					800: '#075985',
  					900: '#0c4a6e',
  				},
  				purple: {
  					50: '#faf5ff',
  					100: '#f3e8ff',
  					200: '#e9d5ff',
  					300: '#d8b4fe',
  					400: '#c084fc',
  					500: '#a855f7',
  					600: '#9333ea',
  					700: '#7e22ce',
  					800: '#6b21a8',
  					900: '#581c87',
  				},
  				pink: {
  					50: '#fdf2f8',
  					100: '#fce7f3',
  					200: '#fbcfe8',
  					300: '#f9a8d4',
  					400: '#f472b6',
  					500: '#ec4899',
  					600: '#db2777',
  					700: '#be185d',
  					800: '#9d174d',
  					900: '#831843',
  				},
  				green: {
  					50: '#f0fdf4',
  					100: '#dcfce7',
  					200: '#bbf7d0',
  					300: '#86efac',
  					400: '#4ade80',
  					500: '#22c55e',
  					600: '#16a34a',
  					700: '#15803d',
  					800: '#166534',
  					900: '#14532d',
  				},
  				yellow: {
  					50: '#fefce8',
  					100: '#fef9c3',
  					200: '#fef08a',
  					300: '#fde047',
  					400: '#facc15',
  					500: '#eab308',
  					600: '#ca8a04',
  					700: '#a16207',
  					800: '#854d0e',
  					900: '#713f12',
  				},
  				peach: {
  					50: '#fff7ed',
  					100: '#ffedd5',
  					200: '#fed7aa',
  					300: '#fdba74',
  					400: '#fb923c',
  					500: '#f97316',
  					600: '#ea580c',
  					700: '#c2410c',
  					800: '#9a3412',
  					900: '#7c2d12',
  				},
  				lavender: {
  					50: '#faf5ff',
  					100: '#f3e8ff',
  					200: '#e9d5ff',
  					300: '#d8b4fe',
  					400: '#c084fc',
  					500: '#a855f7',
  					600: '#9333ea',
  					700: '#7e22ce',
  					800: '#6b21a8',
  					900: '#581c87',
  				},
  				mint: {
  					50: '#ecfdf5',
  					100: '#d1fae5',
  					200: '#a7f3d0',
  					300: '#6ee7b7',
  					400: '#34d399',
  					500: '#10b981',
  					600: '#059669',
  					700: '#047857',
  					800: '#065f46',
  					900: '#064e3b',
  				},
				}
			},
  			// Improve default typography colors (including dark mode)
  			typography: (theme: any) => ({
  				DEFAULT: {
  					css: {
  						color: theme('colors.gray.700'),
  						a: { color: theme('colors.indigo.600'), '&:hover': { color: theme('colors.indigo.700') } },
  						strong: { color: theme('colors.gray.900') },
  						h1: { color: theme('colors.gray.900') },
  						h2: { color: theme('colors.gray.900') },
  						h3: { color: theme('colors.gray.900') },
  						h4: { color: theme('colors.gray.900') },
  						code: {
  							color: theme('colors.pink.700'),
  							backgroundColor: theme('colors.gray.100'),
  							padding: '0.125rem 0.25rem',
  							borderRadius: '0.25rem',
  						},
  						pre: {
  							backgroundColor: theme('colors.gray.900'),
  							color: theme('colors.gray.100'),
  						},
  						blockquote: {
  							color: theme('colors.gray.700'),
  							borderLeftColor: theme('colors.gray.300'),
  						},
  					},
  				},
  				invert: {
  					css: {
  						color: '#d8dee9', // nord4
  						a: { color: '#60a5fa', '&:hover': { color: '#93c5fd' } }, // indigo-400 → 300
  						strong: { color: '#eceff4' }, // nord6
  						h1: { color: '#eceff4' },
  						h2: { color: '#eceff4' },
  						h3: { color: '#eceff4' },
  						h4: { color: '#eceff4' },
  						code: {
  							color: '#f5c2e7',
  							backgroundColor: 'rgba(46, 52, 64, 0.6)', // nord0 with alpha
  							padding: '0.125rem 0.25rem',
  							borderRadius: '0.25rem',
  							border: `1px solid #4c566a`, // nord3
  						},
  						pre: {
  							backgroundColor: '#2e3440', // nord0
  							color: '#eceff4', // nord6
  							border: `1px solid #4c566a`, // nord3
  						},
  						blockquote: {
  							color: '#d8dee9',
  							borderLeftColor: '#4c566a',
  						},
  						hr: { borderColor: '#4c566a' },
  						'ul > li::marker': { color: '#d8dee9' },
  						'ol > li::marker': { color: '#d8dee9' },
  						table: { backgroundColor: '#3b4252', borderColor: '#4c566a' },
  						thead: { th: { color: '#eceff4', borderColor: '#4c566a' } },
  						tbody: { td: { color: '#d8dee9', borderColor: '#4c566a' } },
  					},
  				},
  			}),
  		gridTemplateColumns: {
  			listItem: '35px 1fr',
  			body: '200px 1fr',
  			itemsSentences: '399px 1fr',
  			blogSideLeft: '48px 1fr 40px',
  			blogSideRight: '48px 1fr 120px',
  			blogs: '1fr 200px',
  			closeBlogs: '1fr 80px'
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
  			'slide-down': {
  				from: {
  					transform: 'translateY(-100%)',
  					opacity: '0'
  				},
  				to: {
  					transform: 'translateY(0)',
  					opacity: '1'
  				}
  			}
  		},
  		animation: {
  			'accordion-down': 'accordion-down 0.2s ease-out',
  			'accordion-up': 'accordion-up 0.2s ease-out',
  			'slide-down': 'slide-down 0.3s ease-out'
  		}
  	}
  },
	plugins: [
    require('@tailwindcss/typography'),
      require("tailwindcss-animate")
],
	// Ensure dark mode is class-based with the default `.dark` selector
	darkMode: 'class',
}
export default config







// --------------------------------------------------------

