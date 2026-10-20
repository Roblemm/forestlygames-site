import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isActiveProject,isReleasedProject,projectWorkTab,parseProjectWorkTab} from './project-status';
test('a maintained release is active work and remains a released game',()=>{
 assert.equal(isActiveProject('Updating'),true);assert.equal(isReleasedProject('Updating'),true);
 assert.equal(projectWorkTab('Updating'),'active');assert.equal(isActiveProject('Released'),false);assert.equal(isReleasedProject('Released'),true);
 for(const status of ['Paused','Cancelled','Released'])assert.equal(isActiveProject(status),false);
 assert.equal(projectWorkTab('Active',true),'cancelled');assert.equal(parseProjectWorkTab(undefined),'active');assert.equal(parseProjectWorkTab('released'),'released');
});
