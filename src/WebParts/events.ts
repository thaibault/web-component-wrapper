// -*- coding: utf-8 -*-
/** @module WebParts/events */
'use strict'
/* !
    region header
    [Project page](https://tsickert.com/web-component-wrapper)

    Copyright Torben Sickert (info["~at~"]tsickert.com) 16.12.2012

    License
    -------

    This library written by Torben Sickert stands under a creative commons
    naming 4.0 international license.
    See https://creativecommons.org/licenses/by/4.0/deed.de
    endregion
*/
// region imports
import type {Mapping} from 'clientnode'

import type Web from '../Web'
import type {PropertyConfiguration} from '../type'

import {lowerCase} from 'clientnode'
import {func} from 'clientnode/property-types'
// endregion
/**
 * Component properties and methods needed to attach and forward events.
 */
export type EventsComponent = Pick<
    Web,
    'attachExplicitDefinedOutputEventHandler' |
    'attachImplicitDefinedOutputEventHandler' |
    'dispatchEvent' |
    'externalProperties' |
    'forwardEvent' |
    'internalProperties' |
    'outputEventNames' |
    'reflectEventToProperties' |
    'self' |
    'setInternalPropertyValue'
>
/**
 * Attaches event handler to keep in sync with nested components properties
 * states.
 * @param component - Component instance to handle events for.
 */
export const attachEventHandler = (component: EventsComponent) => {
    if (component.self.eventToPropertyMapping === null)
        return

    /*
        NOTE: We only reflect properties by implicit determined events if
        their where no explicitly defined.
    */
    const somethingDefined: boolean =
        component.attachExplicitDefinedOutputEventHandler()

    component.attachImplicitDefinedOutputEventHandler(!somethingDefined)
}
/**
 * Attach explicitly defined event handler to synchronize internal and
 * external property states.
 * @param component - Component instance to handle events for.
 * @returns Returns "true" if there are some defined and "false" otherwise.
 */
export const attachExplicitDefinedOutputEventHandler = (
    component: EventsComponent
): boolean => {
    if (!component.self.eventToPropertyMapping)
        return false

    // Grab all existing output to property definitions
    let result = false
    for (const name of Object.keys(component.self.eventToPropertyMapping))
        if (!Object.prototype.hasOwnProperty.call(
            component.internalProperties, name
        )) {
            result = true

            component.outputEventNames.add(name)

            component.setInternalPropertyValue(
                name,
                async (...parameters: Array<unknown>): Promise<void> => {
                    const result: Mapping<unknown> | null =
                        await component.reflectEventToProperties(
                            name, parameters
                        )

                    if (result)
                        parameters[0] = result
                    component.forwardEvent(name, parameters)
                }
            )
        }

    return result
}
/**
 * Attach implicitly defined event handler to synchronize internal and
 * external property states.
 * @param component - Component instance to handle events for.
 * @param reflectProperties - Indicates whether implicitly determined
 * properties should be reflected.
 */
export const attachImplicitDefinedOutputEventHandler = (
    component: EventsComponent,
    reflectProperties = true
) => {
    // Determine all event handlers to inject
    for (const [name, type] of Object.entries(component.self.propertyTypes))
        if (
            !Object.prototype.hasOwnProperty.call(
                component.internalProperties, name
            ) &&
            ([func, 'function'] as Array<PropertyConfiguration>)
                .includes(type) &&
            !component.self.renderProperties.includes(name)
        ) {
            component.outputEventNames.add(name)

            component.setInternalPropertyValue(
                name,
                (...parameters: Array<unknown>) => {
                    if (reflectProperties)
                        void component.reflectEventToProperties(
                            name, parameters
                        )

                    component.forwardEvent(name, parameters)
                }
            )
        }
}
/**
 * Triggers all identified events to communicate internal property / state
 * changes.
 * @param component - Component instance to handle events for.
 */
export const triggerOutputEvents = (component: EventsComponent) => {
    for (const name of component.outputEventNames)
        component.forwardEvent(name, [component.externalProperties])
}
/**
 * Forwards given event as the native web event.
 * @param component - Component instance to handle events for.
 * @param name - Event name.
 * @param parameters - Event parameters.
 * @returns False if event is cancelable, and at least one of the event
 * handlers which received event called "Event.preventDefault()",
 * otherwise true will be returned.
 */
export const forwardEvent = (
    component: EventsComponent,
    name: string,
    parameters: Array<unknown>
): boolean => {
    if (name.length > 'onX'.length && name.startsWith('on'))
        name = lowerCase(name.substring(2))

    return component.dispatchEvent(
        new CustomEvent(name, {detail: {parameters}})
    )
}
