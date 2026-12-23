import '@angular/compiler';
import { TestBed } from '@angular/core/testing';
import { BrowserTestingModule, platformBrowserTesting } from '@angular/platform-browser/testing';
import { ChatComponent } from '@threadplane/angular/chat';

TestBed.initTestEnvironment(BrowserTestingModule, platformBrowserTesting());
await TestBed.configureTestingModule({ imports: [ChatComponent] }).compileComponents();
