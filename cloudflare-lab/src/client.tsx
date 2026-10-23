import React from 'react';
import { createRoot } from 'react-dom/client';
import SimpleLab from '../../science-lab/app/simple-lab';
import '../../science-lab/app/simple.css';
import '../../science-lab/app/glass-theme.css';
createRoot(document.getElementById('root')!).render(<SimpleLab/>);
